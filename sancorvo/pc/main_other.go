//go:build !windows

package main

// Only for trying the server part on other systems: prints the address and serves.

import (
	"fmt"
	"os"
	"time"
)

func main() {
	s, err := newServer()
	if err != nil {
		fmt.Println(err)
		os.Exit(1)
	}
	fmt.Println(s.url())
	s.idle(10 * time.Minute)
}
