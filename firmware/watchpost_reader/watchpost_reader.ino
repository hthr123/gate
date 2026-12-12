#include <Arduino.h>
#include <HTTPClient.h>
#include <LittleFS.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_random.h>
#include <sys/time.h>
#include "reader_config.h"

namespace {
constexpr size_t TokenLength = 43;
constexpr unsigned MaxPending = 128;
constexpr unsigned long RetryMs = 10000;
constexpr time_t MinimumClock = 1767225600;  // 2026-01-01 UTC
HardwareSerial cardInput(2);
String input;
bool discardLine = false;
bool ready = false;
unsigned long nextUpload = 0;

bool validCardKey(const String &key) {
  if (key.length() != TokenLength) return false;
  for (size_t i = 0; i < key.length(); ++i) {
    const char ch = key[i];
    if (!((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') ||
          (ch >= '0' && ch <= '9') || ch == '_' || ch == '-')) return false;
  }
  return true;
}

String eventId() {
  uint8_t bytes[16];
  esp_fill_random(bytes, sizeof(bytes));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  char uuid[37];
  snprintf(uuid, sizeof(uuid),
    "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
    bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
    bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]);
  return uuid;
}

String oldestPending(unsigned &count) {
  String oldest;
  count = 0;
  File directory = LittleFS.open("/queue");
  if (!directory || !directory.isDirectory()) return oldest;
  for (File file = directory.openNextFile(); file; file = directory.openNextFile()) {
    if (file.isDirectory()) continue;
    String name = file.name();
    if (!name.endsWith(".json")) continue;
    ++count;
    if (oldest.isEmpty() || name.compareTo(oldest) < 0) oldest = name;
  }
  return oldest.isEmpty() ? oldest : "/queue/" + oldest;
}

void capture(const String &cardKey) {
  if (!validCardKey(cardKey)) {
    Serial.println("TAP_INPUT_INVALID");
    return;
  }
  timeval now{};
  gettimeofday(&now, nullptr);
  if (now.tv_sec < MinimumClock) {
    Serial.println("CLOCK_UNAVAILABLE_TAP_NOT_SAVED");
    return;
  }
  unsigned count;
  oldestPending(count);
  if (count >= MaxPending) {
    Serial.println("QUEUE_FULL_TAP_NOT_SAVED");
    return;
  }

  const time_t seconds = now.tv_sec;
  tm utc{};
  gmtime_r(&seconds, &utc);
  char date[24];
  strftime(date, sizeof(date), "%Y-%m-%dT%H:%M:%S", &utc);
  char suffix[7];
  snprintf(suffix, sizeof(suffix), ".%03luZ", static_cast<unsigned long>(now.tv_usec / 1000));
  const String id = eventId();
  const String timestamp = String(date) + suffix;
  const String path = "/queue/" + timestamp + "_" + id + ".json";
  const String body = "{\"cardKey\":\"" + cardKey + "\",\"eventId\":\"" + id +
    "\",\"capturedAt\":\"" + timestamp + "\"}";
  constexpr char temporary[] = "/pending.tmp";
  File file = LittleFS.open(temporary, FILE_WRITE);
  const size_t written = file ? file.print(body) : 0;
  if (file) {
    file.flush();
    file.close();
  }
  if (written != body.length() || !LittleFS.rename(temporary, path)) {
    Serial.println("STORAGE_ERROR_TAP_NOT_SAVED");
    return;
  }
  Serial.println("TAP_SAVED_PENDING_UPLOAD");
}

void readCardInput() {
  while (cardInput.available()) {
    const char ch = static_cast<char>(cardInput.read());
    if (ch == '\r' || ch == '\n') {
      if (discardLine) Serial.println("TAP_INPUT_INVALID");
      else if (!input.isEmpty()) capture(input);
      input = "";
      discardLine = false;
    } else if (!discardLine) {
      if (input.length() >= TokenLength) discardLine = true;
      else input += ch;
    }
  }
}

void upload() {
  if (WiFi.status() != WL_CONNECTED || time(nullptr) < MinimumClock) return;
  unsigned count;
  const String path = oldestPending(count);
  if (path.isEmpty()) return;

  File file = LittleFS.open(path, FILE_READ);
  if (!file || file.size() == 0 || file.size() > 512) {
    Serial.println("QUEUE_READ_ERROR");
    return;
  }
  const String body = file.readString();
  file.close();

  WiFiClientSecure client;
  client.setCACert(WatchpostRootCa);
  HTTPClient http;
  http.setConnectTimeout(2500);
  http.setTimeout(3000);
  http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
  if (!http.begin(client, WatchpostTapUrl)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Reader-Key", WatchpostReaderKey);
  const int status = http.POST(body);
  const bool accepted = status == 200 && http.getString().indexOf("\"ok\":true") >= 0;
  http.end();

  if (accepted) {
    if (LittleFS.remove(path)) Serial.println("TAP_CONFIRMED");
    else Serial.println("TAP_CONFIRMED_QUEUE_CLEANUP_FAILED");
  } else if (status == 400 || status == 403 || status == 409) {
    const String rejected = "/rejected/" + path.substring(String("/queue/").length());
    if (LittleFS.rename(path, rejected)) Serial.printf("TAP_REJECTED_HTTP_%d\n", status);
    else Serial.println("REJECTION_STORAGE_ERROR");
  } else {
    Serial.println("UPLOAD_UNCONFIRMED_WILL_RETRY");
  }
}
}  // namespace

void setup() {
  Serial.begin(115200);
  cardInput.setRxBufferSize(1024);
  cardInput.begin(9600, SERIAL_8N1, WatchpostReaderRx, -1);
  if (!String(WatchpostTapUrl).startsWith("https://") || !validCardKey(WatchpostReaderKey)) {
    Serial.println("READER_CONFIGURATION_INVALID");
    return;
  }
  if (!LittleFS.begin(false) ||
      (!LittleFS.exists("/queue") && !LittleFS.mkdir("/queue")) ||
      (!LittleFS.exists("/rejected") && !LittleFS.mkdir("/rejected"))) {
    Serial.println("READER_STORAGE_UNAVAILABLE");
    return;
  }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WatchpostWifiSsid, WatchpostWifiPassword);
  configTime(0, 0, "pool.ntp.org");
  ready = true;
}

void loop() {
  if (ready) {
    readCardInput();
    const unsigned long now = millis();
    if (static_cast<long>(now - nextUpload) >= 0) {
      nextUpload = now + RetryMs;
      upload();
    }
  }
  delay(10);
}
