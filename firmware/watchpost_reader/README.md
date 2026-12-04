# Watchpost ESP32 reader uploader

This bench prototype accepts one Watchpost NFC credential per line over
3.3 V UART at 9600 baud. Use a reader/controller that can emit the NDEF text
record as plain serial output, or a USB-to-TTL adapter for the bench test.
A bare RC522 module uses SPI and reads card UIDs in the reference project.
It needs an NDEF adapter or a compatible replacement before it can feed this
sketch. Check the voltage and pinout of the chosen device before connecting it.

Build for an ESP32 with UART2 and LittleFS. Copy `reader_config.example.h` to
`reader_config.h` locally. Set your 4G router's Wi-Fi, the checkpoint reader
key, and the trusted CA for the Watchpost hostname. A blank LittleFS partition
must be initialized before first use. Startup never formats the filesystem.
Keep the configuration and the device's flash private. Queue files contain
card credentials. Protect the enclosure and rotate keys if a device is lost.

The serial monitor reports saved, confirmed and rejected states without
printing keys. Pending records are stored before upload. Time comes from NTP.
A powered reader can continue recording during a connection outage, but
after a cold start without valid time it refuses new taps until the clock
syncs. Already queued files are retained. An offline cold start that must
accept new taps requires a backed-up real-time clock and a firmware adapter.

Use sample cards to test a successful tap, a rejected tap, and a tap during
a network outage. Power-cycle after the saved message, reconnect, and check
the original timestamp and that exactly one event appears in Watchpost.
Review rejected files locally and clear them after recording the outcome.
Persistent rejections consume flash and can eventually prevent new captures.
The pilot endpoint accepts buffered timestamps up to 24 hours old.
