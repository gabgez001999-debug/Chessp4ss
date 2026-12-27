#!/bin/bash
# Builds SanCorvo.exe (Windows 10/11, 64 bit) with the whole game inside. Needs Go only.
set -e; cd "$(dirname "$0")"; rm -rf game; mkdir game; cp -r ../index.html ../app.webmanifest ../icons ../css ../src ../vendor ../assets game/; rm -f game/icons/share.jpg; sed -i '/<meta name="lite"/d' game/index.html
go mod tidy; go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o SanCorvo.exe .
CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o sancorvo-server .
rm -rf game; ls -l SanCorvo.exe sancorvo-server
