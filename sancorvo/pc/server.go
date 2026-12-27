package main

// Serves the embedded game to its own window on 127.0.0.1 and keeps the save file.

import (
	"bytes"
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"
)

//go:embed all:game
var files embed.FS

const firstPort = 47622 // fixed, so the page keeps the same origin from start to start

type server struct {
	addr, key, dir string
	seen           atomic.Int64 // unix seconds of the last request
	full           bool
}

var types = map[string]string{".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webp": "image/webp", ".mp3": "audio/mpeg", ".txt": "text/plain; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json"}

func dataDir() string {
	d, err := os.UserConfigDir()
	if err != nil {
		d = os.TempDir()
	}
	d = filepath.Join(d, "San Corvo")
	os.MkdirAll(d, 0o755)
	return d
}

func newServer() (*server, error) {
	k := make([]byte, 16)
	rand.Read(k)
	s := &server{key: hex.EncodeToString(k), dir: dataDir()}
	var l net.Listener
	var err error
	for p := firstPort; p < firstPort+20; p++ {
		if l, err = net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", p)); err == nil {
			break
		}
	}
	if err != nil {
		return nil, err
	}
	s.addr = l.Addr().String()
	s.seen.Store(time.Now().Unix())
	go (&http.Server{Handler: s, ReadHeaderTimeout: 10 * time.Second}).Serve(l)
	return s, nil
}

func (s *server) url() string  { return "http://" + s.addr + "/" }
func (s *server) file() string { return filepath.Join(s.dir, "spielstand.json") }

// save returns the stored game if it is valid JSON, else "null"
func (s *server) save() []byte {
	for _, f := range []string{s.file(), s.file() + ".alt"} {
		if b, err := os.ReadFile(f); err == nil && json.Valid(b) {
			return b
		}
	}
	return []byte("null")
}

func (s *server) store(b []byte) error {
	if !json.Valid(b) {
		return fmt.Errorf("not json")
	}
	t := s.file() + ".neu"
	if err := os.WriteFile(t, b, 0o644); err != nil {
		return err
	}
	os.Remove(s.file() + ".alt")
	os.Rename(s.file(), s.file()+".alt")
	return os.Rename(t, s.file())
}

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.seen.Store(time.Now().Unix())
	if r.Host != s.addr { // other sites must not reach the save file by name tricks
		http.Error(w, "", http.StatusForbidden)
		return
	}
	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cache-Control", "no-cache")
	switch {
	case r.URL.Path == "/save" && r.Method == http.MethodPut:
		if r.Header.Get("X-Key") != s.key {
			http.Error(w, "", http.StatusForbidden)
			return
		}
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<18))
		if err == nil {
			err = s.store(b)
		}
		if err != nil {
			http.Error(w, "", http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	case r.URL.Path == "/alive":
		w.WriteHeader(http.StatusNoContent)
		return
	case r.Method != http.MethodGet && r.Method != http.MethodHead:
		http.Error(w, "", http.StatusMethodNotAllowed)
		return
	}
	name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if name == "" {
		name = "index.html"
	}
	b, err := fs.ReadFile(files, "game/"+name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	if name == "index.html" {
		// \u003c keeps a "</script>" inside the save from ending the script
		b = bytes.Replace(b, []byte("<head>"), []byte(`<head><script>window.SC_PC={key:"`+s.key+`",save:`+strings.ReplaceAll(string(s.save()), "<", `\u003c`)+`}</script>`), 1)
	}
	t := types[path.Ext(name)]
	if t == "" {
		t = "application/octet-stream"
	}
	h.Set("Content-Type", t)
	h.Set("Content-Length", fmt.Sprint(len(b)))
	if r.Method == http.MethodGet {
		w.Write(b)
	}
}

// idle blocks until the page has been silent for d (it calls /alive every few seconds)
func (s *server) idle(d time.Duration) {
	for time.Since(time.Unix(s.seen.Load(), 0)) < d {
		time.Sleep(time.Second)
	}
}
