package main

import (
    "embed"
    "fmt"
    "io/fs"
    "net"
    "net/http"
    "os"
    "os/exec"
    "path/filepath"
    "strings"
    "time"
)

//go:embed all:dist
var assets embed.FS

const address = "127.0.0.1:47831"

func openWindow(url string) error {
    for _, root := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LOCALAPPDATA")} {
        if root == "" { continue }
        edge := filepath.Join(root, "Microsoft", "Edge", "Application", "msedge.exe")
        if _, err := os.Stat(edge); err == nil {
            if err := exec.Command(edge, "--app="+url).Start(); err == nil { return nil }
        }
    }
    return exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url).Start()
}

func main() {
    url := "http://" + address
    listener, err := net.Listen("tcp4", address)
    if err != nil {
        fmt.Println("Cannot start Watchpost. Close any previous Watchpost console and try again.")
        fmt.Println(err)
        fmt.Scanln()
        return
    }
    defer listener.Close()
    root, err := fs.Sub(assets, "dist")
    if err != nil { panic(err) }
    configDir, err := os.UserConfigDir()
    var inbox *ebsInbox
    if err == nil {
        directory := filepath.Join(configDir, "Watchpost", "OSM-Inbox")
        err = os.MkdirAll(directory, 0700)
        if err == nil {
            var osm net.Listener
            osm, err = net.Listen("tcp4", ebsAddress)
            if err == nil {
                defer osm.Close()
                inbox = &ebsInbox{directory: directory}
                go inbox.serve(osm)
                fmt.Println("OSM.Server XML analyzer:", ebsAddress)
            }
        }
    }
    if err != nil { fmt.Fprintln(os.Stderr, "OSM.Server receiver unavailable:", err) }
    static := http.FileServer(http.FS(root))
    server := &http.Server{ReadHeaderTimeout: 5*time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        if r.Host != address { http.Error(w, "Invalid host", http.StatusBadRequest); return }
        if r.Method != http.MethodGet && r.Method != http.MethodHead { http.Error(w,"Read-only preview",http.StatusMethodNotAllowed); return }
        if strings.TrimSuffix(r.URL.Path,"/") == "/supervisor/demo" {
            r.URL.Path = "/"
        }
        if r.URL.Path == "/api/ebs/reads" {
            if inbox == nil { http.Error(w, "OSM.Server receiver unavailable", 503); return }
            inbox.recent(w, r)
            return
        }
        if strings.HasPrefix(r.URL.Path, "/api/") { http.NotFound(w,r); return }
        static.ServeHTTP(w,r)
    })}
    fmt.Println("Watchpost Security Management System | Sample workspace")
    fmt.Println("Control room:",url)
    fmt.Println("Supervisor:",url+"/supervisor/demo")
    fmt.Println("Keep this window open while using Watchpost. Close it to stop the app.")
    if len(os.Args) != 2 || os.Args[1] != "--no-browser" {
        if err := openWindow(url); err != nil { fmt.Println("Open the control-room address in your browser.") }
    }
    if err := server.Serve(listener); err != nil { fmt.Println(err) }
}
