package main

import (
    "crypto/sha256"
    "encoding/hex"
    "encoding/json"
    "encoding/xml"
    "fmt"
    "io"
    "net"
    "net/http"
    "os"
    "path/filepath"
    "sort"
    "strconv"
    "strings"
    "sync"
    "time"
)

// OSM.Server connects as the TCP client. Keep this on loopback so the
// analyzer exchange stays on the PC that hosts OSM.Server.
const ebsAddress = "127.0.0.1:47832"
const maxXML = 256 * 1024

type ebsMessage struct {
    Type string `xml:"dt,attr" json:"type"`
    Serial string `xml:"sn,attr" json:"serial"`
    DeviceTime string `xml:"dts,attr" json:"deviceTime,omitempty"`
    ServerTime string `xml:"csts,attr" json:"serverTime"`
    Source string `xml:"src,attr" json:"source"`
    Event string `xml:"evt,attr" json:"event"`
    Data string `xml:"evtData,attr" json:"data"`
}

type ebsPacket struct {
    Sequence string `xml:"sq,attr" json:"sequence"`
    Server string `xml:"id,attr" json:"server"`
    Messages []ebsMessage `xml:"msg" json:"messages"`
}

type ebsInbox struct {
    directory string
    mu sync.Mutex
}

func (inbox *ebsInbox) store(packet ebsPacket) error {
    contents, err := json.Marshal(packet)
    if err != nil { return err }
    // Retransmits differ in rep. A server restart can reuse sq, so include
    // the message contents in the receipt key.
    hash := sha256.Sum256(contents)
    target := filepath.Join(inbox.directory, hex.EncodeToString(hash[:]) + ".json")
    inbox.mu.Lock()
    defer inbox.mu.Unlock()
    if _, err := os.Stat(target); err == nil { return nil } else if !os.IsNotExist(err) { return err }

    file, err := os.CreateTemp(inbox.directory, ".packet-")
    if err != nil { return err }
    defer os.Remove(file.Name())
    if _, err := file.Write(contents); err != nil { file.Close(); return err }
    if err := file.Sync(); err != nil { file.Close(); return err }
    if err := file.Close(); err != nil { return err }
    return os.Rename(file.Name(), target)
}

func (inbox *ebsInbox) handle(conn net.Conn) error {
    defer conn.Close()
    reader := &io.LimitedReader{R: conn, N: maxXML}
    decoder := xml.NewDecoder(reader)
    opened := false
    for {
        reader.N = maxXML
        conn.SetReadDeadline(time.Now().Add(5 * time.Minute))
        token, err := decoder.Token()
        if err != nil { return err }
        switch value := token.(type) {
        case xml.ProcInst:
            if opened || value.Target != "xml" { return fmt.Errorf("unexpected processing instruction") }
        case xml.CharData:
            if strings.TrimSpace(string(value)) != "" { return fmt.Errorf("unexpected character data") }
        case xml.StartElement:
            if value.Name.Space != "" { return fmt.Errorf("unexpected XML namespace") }
            switch {
            case !opened && value.Name.Local == "xml_cs":
                opened = true
                conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
                if _, err := io.WriteString(conn, "<?xml version=\"1.0\" encoding=\"UTF-8\"?><xml_al>"); err != nil { return err }
            case opened && value.Name.Local == "packet":
                var packet ebsPacket
                if err := decoder.DecodeElement(&packet, &value); err != nil { return err }
                if _, err := strconv.ParseUint(packet.Sequence, 10, 64); err != nil || packet.Server == "" || len(packet.Messages) > 50 {
                    return fmt.Errorf("invalid packet metadata")
                }
                if err := inbox.store(packet); err != nil { return err }
                conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
                if _, err := fmt.Fprintf(conn, "<msg command=\"commit\" sq=\"%s\"/>", packet.Sequence); err != nil { return err }
            default:
                return fmt.Errorf("unexpected analyzer element")
            }
        case xml.EndElement:
            if value.Name.Local != "xml_cs" || !opened { return fmt.Errorf("unexpected closing element") }
            conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
            _, err := io.WriteString(conn, "</xml_al>")
            return err
        default:
            return fmt.Errorf("unsupported XML token")
        }
    }
}

func (inbox *ebsInbox) serve(listener net.Listener) {
    slots := make(chan struct{}, 4)
    for {
        conn, err := listener.Accept()
        if err != nil { return }
        select {
        case slots <- struct{}{}:
            go func() {
                defer func() { <-slots }()
                if err := inbox.handle(conn); err != nil && err != io.EOF {
                    fmt.Fprintln(os.Stderr, "OSM.Server connection:", err)
                }
            }()
        default:
            conn.Close()
        }
    }
}

func (inbox *ebsInbox) recent(w http.ResponseWriter, r *http.Request) {
    entries, err := os.ReadDir(inbox.directory)
    if err != nil { http.Error(w, "Unable to read local inbox", 500); return }
    var packets []os.FileInfo
    for _, entry := range entries {
        if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".json") {
            if info, err := entry.Info(); err == nil { packets = append(packets, info) }
        }
    }
    sort.Slice(packets, func(i, j int) bool { return packets[i].ModTime().After(packets[j].ModTime()) })

    reads := make([]ebsMessage, 0, 50)
    for _, file := range packets {
        contents, err := os.ReadFile(filepath.Join(inbox.directory, file.Name()))
        if err != nil { http.Error(w, "Unable to read local packet", 500); return }
        var packet ebsPacket
        if json.Unmarshal(contents, &packet) != nil { http.Error(w, "Unable to decode local packet", 500); return }
        for i := len(packet.Messages) - 1; i >= 0 && len(reads) < 50; i-- {
            message := packet.Messages[i]
            if (message.Type == "at" || message.Type == "ag") && strings.EqualFold(message.Event, "READ") {
                reads = append(reads, message)
            }
        }
        if len(reads) == 50 { break }
    }
    w.Header().Set("Content-Type", "application/json")
    w.Header().Set("Cache-Control", "no-store")
    json.NewEncoder(w).Encode(reads)
}
