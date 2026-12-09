package main

import (
    "bufio"
    "encoding/json"
    "io"
    "net"
    "net/http"
    "net/http/httptest"
    "os"
    "strings"
    "testing"
    "time"
)

func TestOSMAnalyzerExchange(t *testing.T) {
    inbox := &ebsInbox{directory: t.TempDir()}
    receiver, sender := net.Pipe()
    defer sender.Close()
    sender.SetDeadline(time.Now().Add(5 * time.Second))
    done := make(chan error, 1)
    go func() { done <- inbox.handle(receiver) }()
    output := bufio.NewReader(sender)
    exchange := func(input, expected string) {
        t.Helper()
        if _, err := io.WriteString(sender, input); err != nil { t.Fatal(err) }
        reply := make([]byte, len(expected))
        if _, err := io.ReadFull(output, reply); err != nil { t.Fatal(err) }
        if string(reply) != expected { t.Fatalf("reply = %q, want %q", reply, expected) }
    }
    exchange(`<?xml version="1.0" encoding="UTF-8"?><xml_cs>`, `<?xml version="1.0" encoding="UTF-8"?><xml_al>`)
    sendPacket := func(attempt, timestamp, tag string) {
        t.Helper()
        packet := `<packet sq="3" id="desk" count="2" rep="`+attempt+`"><msg dt="at" sn="AT-TEST-1" csts="`+timestamp+`" src="CELL1" evt="READ" evtData="`+tag+`"/></packet>`
        exchange(packet, `<msg command="commit" sq="3"/>`)
    }
    sendPacket("1", "2026-12-07 08:00:00", "0xAABBCCDDEE")
    sendPacket("2", "2026-12-07 08:00:00", "0xAABBCCDDEE")
    sendPacket("1", "2026-12-07 09:00:00", "0x0102030405")
    exchange("</xml_cs>", "</xml_al>")
    if err := <-done; err != nil { t.Fatal(err) }

    recorder := httptest.NewRecorder()
    inbox.recent(recorder, httptest.NewRequest(http.MethodGet, "/api/ebs/reads", nil))
    var reads []ebsMessage
    if err := json.Unmarshal(recorder.Body.Bytes(), &reads); err != nil { t.Fatal(err) }
    if len(reads) != 2 { t.Fatalf("expected two distinct reads, got %d", len(reads)) }
    for _, read := range reads {
        if read.Serial != "AT-TEST-1" || read.DeviceTime != "" || !strings.HasPrefix(read.Data, "0x") {
            t.Fatalf("invalid read: %+v", read)
        }
    }
}

func TestOSMStorageFailureDoesNotAcknowledge(t *testing.T) {
    folder := t.TempDir()
    if err := os.Remove(folder); err != nil { t.Fatal(err) }
    inbox := &ebsInbox{directory: folder}
    receiver, sender := net.Pipe()
    defer sender.Close()
    sender.SetDeadline(time.Now().Add(5 * time.Second))
    done := make(chan error, 1)
    go func() { done <- inbox.handle(receiver) }()

    io.WriteString(sender, "<xml_cs>")
    header := make([]byte, len(`<?xml version="1.0" encoding="UTF-8"?><xml_al>`))
    if _, err := io.ReadFull(sender, header); err != nil { t.Fatal(err) }
    io.WriteString(sender, `<packet sq="1" id="desk" count="1" rep="1"><msg dt="at"/></packet>`)
    rest, err := io.ReadAll(sender)
    if err != nil || len(rest) != 0 { t.Fatalf("unexpected reply on storage failure: %q (%v)", rest, err) }
    if err := <-done; err == nil { t.Fatal("expected storage error") }
}
