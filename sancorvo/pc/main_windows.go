package main

// San Corvo for Windows: one window, one web view, everything embedded.

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
	"unsafe"

	"github.com/wailsapp/go-webview2/pkg/edge"
	"github.com/wailsapp/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	fn       = map[string]*windows.LazyProc{}
)

func call(name string, a ...uintptr) uintptr {
	p := fn[name]
	if p == nil {
		p = user32.NewProc(name)
		fn[name] = p
	}
	r, _, _ := p.Call(a...)
	return r
}

func u16(s string) uintptr { p, _ := windows.UTF16PtrFromString(s); return uintptr(unsafe.Pointer(p)) }

type wndClass struct {
	size, style                        uint32
	proc                               uintptr
	clsExtra, wndExtra                 int32
	instance, icon, cursor, background uintptr
	menu, name                         *uint16
	iconSm                             uintptr
}
type rect struct{ l, t, r, b int32 }
type monitorInfo struct {
	size          uint32
	monitor, work rect
	flags         uint32
}
type placement struct {
	length, flags, show uint32
	min, max            [2]int32
	normal              rect
}
type message struct {
	hwnd           uintptr
	msg            uint32
	wparam, lparam uintptr
	time           uint32
	pt             [2]int32
	_              uint32
}

const (
	class, title = "SanCorvoWindow", "San Corvo"
	overlapped   = 0x00CF0000
	clipKids     = 0x02000000
	gwlStyle     = ^uintptr(15) // -16
	wmDestroy    = 0x0002
	wmMove       = 0x0003
	wmSize       = 0x0005
	wmSetFocus   = 0x0007
	wmClose      = 0x0010
	wmMinMax     = 0x0024
	wmSysCommand = 0x0112
	wmMoving     = 0x0216
	wmDpi        = 0x02E0
	wmTimer      = 0x0113
	wmApp        = 0x8000
	vkReturn     = 0x0D
	vkMenu       = 0x12
	vkF4         = 0x73
	vkF11        = 0x7A
	swpFrame     = 0x0020 | 0x0200
	swpStay      = 0x0001 | 0x0002 | 0x0004
)

type app struct {
	hwnd  uintptr
	c     *edge.Chromium
	ready bool
	full  bool
	place placement
	srv   *server
}

var a app

var fixed = os.Getenv("SANCORVO_WEBVIEW") // folder of a fixed WebView2 version, for tests

func (a *app) flag() string { return filepath.Join(a.srv.dir, "fenster") } // exists: start in a window

func (a *app) setFull(on bool) {
	if on == a.full {
		return
	}
	style := call("GetWindowLongPtrW", a.hwnd, gwlStyle)
	if on {
		m := monitorInfo{}
		m.size = uint32(unsafe.Sizeof(m))
		a.place.length = uint32(unsafe.Sizeof(a.place))
		if call("GetWindowPlacement", a.hwnd, uintptr(unsafe.Pointer(&a.place))) == 0 || call("GetMonitorInfoW", call("MonitorFromWindow", a.hwnd, 1), uintptr(unsafe.Pointer(&m))) == 0 {
			return
		}
		call("SetWindowLongPtrW", a.hwnd, gwlStyle, style&^overlapped)
		q := m.monitor
		call("SetWindowPos", a.hwnd, 0, uintptr(q.l), uintptr(q.t), uintptr(q.r-q.l), uintptr(q.b-q.t), swpFrame)
		os.Remove(a.flag())
	} else {
		call("SetWindowLongPtrW", a.hwnd, gwlStyle, style|overlapped)
		call("SetWindowPlacement", a.hwnd, uintptr(unsafe.Pointer(&a.place)))
		call("SetWindowPos", a.hwnd, 0, 0, 0, 0, 0, swpStay|swpFrame)
		os.WriteFile(a.flag(), nil, 0o644)
	}
	a.full = on
}

func proc(h, m, w, l uintptr) uintptr {
	switch m {
	case wmSize:
		if a.ready {
			if w == 1 { // minimized: the page pauses
				a.c.Hide()
			} else {
				a.c.Show()
				a.c.Resize()
			}
		}
		return 0
	case wmMove, wmMoving:
		if a.ready {
			a.c.NotifyParentWindowPositionChanged()
		}
	case wmSetFocus:
		if a.ready {
			a.c.Focus()
		}
		return 0
	case wmDpi:
		q := (*rect)(unsafe.Pointer(l))
		if !a.full {
			call("SetWindowPos", h, 0, uintptr(q.l), uintptr(q.t), uintptr(q.r-q.l), uintptr(q.b-q.t), 0x0004|0x0010)
		}
		return 0
	case wmSysCommand:
		if c := w & 0xFFF0; c == 0xF100 || c == 0xF140 || c == 0xF170 { // Alt menu, screen saver, monitor off
			return 0
		}
	case wmApp: // from the page or a key: 1 full screen, 2 quit
		if w == 1 {
			a.setFull(!a.full)
		} else {
			call("DestroyWindow", h)
		}
		return 0
	case wmTimer: // the web view never came up: play in the browser
		call("KillTimer", h, 1)
		if !a.ready {
			call("ShowWindow", h, 0)
			browser(a.srv)
			os.Exit(0)
		}
		return 0
	case wmDestroy:
		call("PostQuitMessage", 0)
		return 0
	}
	return call("DefWindowProcW", h, m, w, l)
}

func fatal(s string) {
	call("MessageBoxW", 0, u16(s), u16(title), 0x10)
	os.Exit(1)
}

func main() {
	runtime.LockOSThread()
	if _, err := windows.CreateMutex(nil, false, (*uint16)(unsafe.Pointer(u16("SanCorvoRunning")))); err == windows.ERROR_ALREADY_EXISTS {
		if h := call("FindWindowW", u16(class), 0); h != 0 {
			call("ShowWindow", h, 9)
			call("SetForegroundWindow", h)
			return
		}
	}
	s, err := newServer()
	if err != nil {
		fatal("San Corvo kann nicht starten: " + err.Error())
	}
	a.srv = s
	kernel32.NewProc("SetThreadExecutionState").Call(0x80000003) // no sleep, no dark screen while playing
	if v, err := webviewloader.GetAvailableCoreWebView2BrowserVersionString(fixed); err != nil || v == "" {
		browser(s)
		return
	}
	window(s)
}

func window(s *server) {
	inst, _, _ := kernel32.NewProc("GetModuleHandleW").Call(0)
	brush, _, _ := gdi32.NewProc("CreateSolidBrush").Call(0x1A110B)
	name, _ := windows.UTF16PtrFromString(class)
	wc := wndClass{proc: windows.NewCallback(proc), instance: inst, icon: call("LoadIconW", inst, 1), cursor: call("LoadCursorW", 0, 32512), background: brush, name: name}
	wc.size = uint32(unsafe.Sizeof(wc))
	wc.iconSm = wc.icon
	if call("RegisterClassExW", uintptr(unsafe.Pointer(&wc))) == 0 {
		fatal("San Corvo kann kein Fenster öffnen.")
	}
	m := monitorInfo{}
	m.size = uint32(unsafe.Sizeof(m))
	call("GetMonitorInfoW", call("MonitorFromPoint", 0, 1), uintptr(unsafe.Pointer(&m)))
	W, H := m.work.r-m.work.l, m.work.b-m.work.t
	w, h := W*4/5, H*4/5
	a.hwnd = call("CreateWindowExW", 0, u16(class), u16(title), overlapped|clipKids, uintptr(m.work.l+(W-w)/2), uintptr(m.work.t+(H-h)/2), uintptr(w), uintptr(h), 0, 0, inst, 0)
	if a.hwnd == 0 {
		fatal("San Corvo kann kein Fenster öffnen.")
	}
	if _, err := os.Stat(a.flag()); err != nil {
		a.setFull(true)
	}
	call("ShowWindow", a.hwnd, 5)
	call("UpdateWindow", a.hwnd)

	call("SetTimer", a.hwnd, 1, 40000, 0)

	c := edge.NewChromium()
	a.c = c
	c.DataPath = cacheDir("WebView")
	c.AdditionalBrowserArgs = []string{"--force_high_performance_gpu", "--autoplay-policy=no-user-gesture-required", "--disable-pinch", "--overscroll-history-navigation=0"}
	c.BrowserPath = fixed
	if x := os.Getenv("SANCORVO_ARGS"); x != "" {
		c.AdditionalBrowserArgs = append(c.AdditionalBrowserArgs, x)
	}
	c.SetErrorCallback(func(err error) { // no web view after all: play in the browser
		if !a.ready {
			call("ShowWindow", a.hwnd, 0)
			browser(s)
			os.Exit(0)
		}
		fatal("San Corvo wurde beendet: " + err.Error())
	})
	c.MessageCallback = func(m string, _ *edge.ICoreWebView2, _ *edge.ICoreWebView2WebMessageReceivedEventArgs) {
		switch m {
		case "full":
			call("PostMessageW", a.hwnd, wmApp, 1, 0)
		case "quit":
			call("PostMessageW", a.hwnd, wmApp, 2, 0)
		}
	}
	c.AcceleratorKeyCallback = func(k uint) bool {
		alt := call("GetKeyState", vkMenu)&0x8000 != 0
		switch {
		case k == vkF11 || k == vkReturn && alt:
			call("PostMessageW", a.hwnd, wmApp, 1, 0)
			return true
		case k == vkF4 && alt:
			call("PostMessageW", a.hwnd, wmClose, 0, 0)
			return true
		}
		return false
	}
	c.ProcessFailedCallback = func(_ *edge.ICoreWebView2, e *edge.ICoreWebView2ProcessFailedEventArgs) {
		switch k, _ := e.GetProcessFailedKind(); k {
		case edge.COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED:
			fatal("Die Anzeige wurde beendet. Bitte starte San Corvo neu.")
		case edge.COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED:
			c.Navigate(s.url())
		}
	}
	if !c.Embed(a.hwnd) {
		fatal("Die Anzeige startet nicht.")
	}
	if q, err := c.GetSettings(); err == nil {
		q.PutAreDefaultContextMenusEnabled(false)
		q.PutAreDevToolsEnabled(os.Getenv("SANCORVO_DEV") != "")
		q.PutIsStatusBarEnabled(false)
		q.PutIsZoomControlEnabled(false)
		if q3 := q.GetICoreWebView2Settings3(); q3 != nil {
			q3.PutAreBrowserAcceleratorKeysEnabled(false)
		}
	}
	a.ready = true
	c.Resize()
	c.Show()
	c.Navigate(s.url())
	c.Focus()
	var q message
	for int32(call("GetMessageW", uintptr(unsafe.Pointer(&q)), 0, 0, 0)) > 0 {
		call("TranslateMessage", uintptr(unsafe.Pointer(&q)))
		call("DispatchMessageW", uintptr(unsafe.Pointer(&q)))
	}
}

// browser plays without the web view: Edge or Chrome as a bare window, else whatever opens links
func browser(s *server) {
	args := []string{"--app=" + s.url(), "--user-data-dir=" + cacheDir("Browser"), "--start-fullscreen", "--no-first-run", "--no-default-browser-check", "--force_high_performance_gpu", "--autoplay-policy=no-user-gesture-required"}
	for _, n := range []string{"msedge.exe", "chrome.exe"} {
		if p := appPath(n); p != "" {
			if c := exec.Command(p, args...); c.Start() == nil {
				c.Wait()
				s.idle(25 * time.Second)
				return
			}
		}
	}
	if err := windows.ShellExecute(0, nil, (*uint16)(unsafe.Pointer(u16(s.url()))), nil, nil, windows.SW_SHOWNORMAL); err != nil {
		fatal(fmt.Sprintf("Öffne im Browser: %s", s.url()))
	}
	s.seen.Store(time.Now().Add(time.Minute).Unix())
	s.idle(25 * time.Second)
}

// cacheDir is the place for what the browser part keeps, apart from the save file
func cacheDir(n string) string {
	d, err := os.UserCacheDir()
	if err != nil {
		d = os.TempDir()
	}
	d = filepath.Join(d, "San Corvo", n)
	os.MkdirAll(d, 0o755)
	return d
}

func appPath(n string) string {
	for _, root := range []registry.Key{registry.CURRENT_USER, registry.LOCAL_MACHINE} {
		k, err := registry.OpenKey(root, `SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\`+n, registry.QUERY_VALUE)
		if err != nil {
			continue
		}
		p, _, err := k.GetStringValue("")
		k.Close()
		if err == nil {
			if _, err = os.Stat(p); err == nil {
				return p
			}
		}
	}
	return ""
}
