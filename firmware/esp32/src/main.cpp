// ESP32 firmware for the wayfinding column (robot-zuil).
//
// The Raspberry Pi is i2c master; we are the slave at 0x42 and speak the framed
// protocol in schema/device-protocol.md. On top of the original wayfinding
// commands this drives the piston on connector CYL1 from the "Hoogte" slider.
//
// Piston hardware (taken from the stand-alone test program that ran before):
//   RELAY_K1 (GPIO 25)  motor power. LOW = running, HIGH = stopped.
//   RELAY_K3 (GPIO 32)  direction.   HIGH = up,     LOW  = down.
//   Signal lamp, active LOW: red GPIO 17, yellow GPIO 16, green GPIO 4.
// The relay sequence (power off, 500 ms, set direction, 500 ms, power on) and
// Travel times: measured on the real pole a full stroke takes about 80 s up and
// 30 s down (the test program's 40 s up only reached half way). They can be
// changed from the Pi with SET_TRAVEL_TIMES and are kept in flash (NVS).
//
// There is no position sensor, so the position is an estimate from run time:
//   * every stop stores the estimate in flash, and a "moving" flag is stored
//     while the motor runs. At power-on a clean stop is trusted and nothing
//     moves; if the power went while moving, the piston homes: one full down
//     stroke plus END_OVERRUN_MS: 0 %;
//   * a run to 0 % or 100 % keeps the motor on for END_OVERRUN_MS after the
//     estimate gets there. The cylinder's built-in end stop cuts it, so the
//     estimate is snapped back to the true end and any drift is gone.
//
// i2c constraints (see protocol doc): onReceive() only copies bytes; all work
// happens in loop(), and the reply is staged for the master's next read.
//
// GPIO 4 was the protocol's optional attention line, but on this board it is
// the green lamp, so the attention line is not used. Set the attention pin to
// -1 under Instellingen -> Apparaat & i2c on the Pi.

#include <Arduino.h>
#include <Preferences.h>
#include <Wire.h>

#include "protocol.h"
#include "soc/rtc_cntl_reg.h"
#include "soc/soc.h"

// --- Pins --------------------------------------------------------------------

static const uint8_t PIN_SDA = 21;
static const uint8_t PIN_SCL = 22;

static const uint8_t PIN_RELAY_K1 = 25;  // power: LOW = on
static const uint8_t PIN_RELAY_K3 = 32;  // direction: HIGH = up

static const uint8_t PIN_LAMP_RED = 17;
static const uint8_t PIN_LAMP_YELLOW = 16;
static const uint8_t PIN_LAMP_GREEN = 4;

// Placeholder for SHOW_DIRECTION until the room indicators are wired.
static const uint8_t PIN_STATUS_LED = 2;

// --- Piston timing -----------------------------------------------------------

static const uint8_t DEFAULT_UP_S = 80;     // full stroke up
static const uint8_t DEFAULT_DOWN_S = 30;   // full stroke down
static const uint8_t MIN_TRAVEL_S = 5;
static const uint8_t MAX_TRAVEL_S = 250;

static uint32_t g_up_ms = DEFAULT_UP_S * 1000UL;
static uint32_t g_down_ms = DEFAULT_DOWN_S * 1000UL;
static Preferences g_prefs;
static const uint32_t RELAY_SETTLE_MS = 500;
static const uint32_t BLINK_MS = 400;
static const uint32_t STARTUP_GREEN_MS = 2000;
// Extra run time at 0 % and 100 %, so the end stop is really reached.
static const uint32_t END_OVERRUN_MS = 2000;

// Position in thousandths of the full stroke: 0 = fully down, 1000 = fully up.
static const int32_t FULL = 1000;
// Closer than this to the target counts as there (1 %). Stops relay chatter
// while someone drags the slider.
static const int32_t DEADBAND = 10;

// --- i2c state ---------------------------------------------------------------

static volatile uint8_t g_rx[ZUIL_MAX_FRAME];
static volatile uint8_t g_rx_len = 0;
static volatile bool g_command_pending = false;

static uint8_t g_reply[ZUIL_MAX_FRAME];
static volatile uint8_t g_reply_len = 0;

// --- Piston state ------------------------------------------------------------

enum class Motion : uint8_t {
  Stopped,
  Stopping,   // power cut, waiting before the direction relay may change
  Arming,     // direction set, waiting before power goes on
  Moving,
};

static Motion g_motion = Motion::Stopped;
static bool g_up = false;              // direction of the current/next run
static int32_t g_position = 0;         // estimate, 0..FULL
static int32_t g_target = 0;           // where the host wants it
static bool g_homing = false;          // the power-on run to 0 %
static uint32_t g_phase_since = 0;     // when the current Motion phase began
static uint32_t g_last_tick = 0;       // last position integration
static uint32_t g_tick_remainder = 0;  // carries sub-step time between ticks
static uint32_t g_end_since = 0;       // when the estimate hit the end (0 = not yet)
static bool g_at_end = false;          // g_end_since is valid

static uint32_t g_last_blink = 0;
static bool g_blink_on = false;

// --- Helpers -----------------------------------------------------------------

static void setLamp(bool red, bool yellow, bool green) {
  digitalWrite(PIN_LAMP_RED, red ? LOW : HIGH);
  digitalWrite(PIN_LAMP_YELLOW, yellow ? LOW : HIGH);
  digitalWrite(PIN_LAMP_GREEN, green ? LOW : HIGH);
}

static void powerOff() { digitalWrite(PIN_RELAY_K1, HIGH); }
static void powerOn() { digitalWrite(PIN_RELAY_K1, LOW); }

static void stageReply(uint8_t code, const uint8_t *payload, uint8_t payload_len) {
  uint8_t frame[ZUIL_MAX_FRAME];
  uint8_t length = zuil_encode(code, payload, payload_len, frame);

  noInterrupts();
  for (uint8_t i = 0; i < length; i++) {
    g_reply[i] = frame[i];
  }
  g_reply_len = length;
  interrupts();
}

static uint8_t percent(int32_t thousandths) {
  return (uint8_t)((thousandths + 5) / 10);
}

// --- i2c callbacks (keep short) ------------------------------------------------

static void onReceive(int count) {
  uint8_t len = 0;

  while (Wire.available() && len < ZUIL_MAX_FRAME) {
    g_rx[len++] = (uint8_t)Wire.read();
  }

  // Drain anything that did not fit, or the next transfer starts mid-frame.
  while (Wire.available()) {
    Wire.read();
  }

  g_rx_len = len;
  g_command_pending = true;
  (void)count;
}

static void onRequest() {
  if (g_reply_len == 0) {
    uint8_t frame[3];
    uint8_t length = zuil_encode(ZUIL_RSP_NACK, nullptr, 0, frame);
    Wire.write(frame, length);
    return;
  }

  Wire.write(g_reply, g_reply_len);
}

// --- Piston state machine ------------------------------------------------------

// Starts the relay sequence for a run in direction `up`.
static void beginRun(bool up, uint32_t now) {
  g_up = up;
  powerOff();
  g_motion = Motion::Stopping;
  g_phase_since = now;
  Serial.printf("piston: %s to %u%%\n", up ? "up" : "down", percent(g_target));
}

// The estimate as it was at the last stop, kept across power cycles. Only
// written when it changed, to spare the flash.
static void savePosition() {
  const int16_t pos = (int16_t)g_position;
  if (g_prefs.getShort("pos", -1) != pos) {
    g_prefs.putShort("pos", pos);
  }
  if (g_prefs.getBool("moving", true)) {
    g_prefs.putBool("moving", false);
  }
}

static void stopRun(uint32_t now) {
  powerOff();
  digitalWrite(PIN_RELAY_K3, LOW);
  g_motion = Motion::Stopped;
  g_phase_since = now;
  g_at_end = false;
  setLamp(false, false, false);
  savePosition();
  Serial.printf("piston: stopped at ~%u%%\n", percent(g_position));
}

// Integrates the estimate while the motor runs.
static void track(uint32_t now) {
  uint32_t elapsed = now - g_last_tick + g_tick_remainder;
  g_last_tick = now;

  const uint32_t ms_per_step = (g_up ? g_up_ms : g_down_ms) / FULL;  // e.g. 80 or 30 ms
  const int32_t steps = (int32_t)(elapsed / ms_per_step);
  g_tick_remainder = elapsed % ms_per_step;

  g_position += g_up ? steps : -steps;
  if (g_position < 0) g_position = 0;
  if (g_position > FULL) g_position = FULL;
}

static void blink(uint32_t now) {
  if (now - g_last_blink < BLINK_MS) {
    return;
  }

  g_last_blink = now;
  g_blink_on = !g_blink_on;
  // Yellow while going up, red while going down, as the test program did.
  setLamp(!g_up && g_blink_on, g_up && g_blink_on, false);
}

static void servicePiston(uint32_t now) {
  switch (g_motion) {
    case Motion::Stopped: {
      if (g_homing) {
        return;  // homing is started explicitly in setup()
      }

      const int32_t error = g_target - g_position;
      if (error > DEADBAND || (g_target == FULL && g_position < FULL)) {
        beginRun(true, now);
      } else if (error < -DEADBAND || (g_target == 0 && g_position > 0)) {
        beginRun(false, now);
      }
      return;
    }

    case Motion::Stopping:
      if (now - g_phase_since >= RELAY_SETTLE_MS) {
        digitalWrite(PIN_RELAY_K3, g_up ? HIGH : LOW);
        g_motion = Motion::Arming;
        g_phase_since = now;
      }
      return;

    case Motion::Arming:
      if (now - g_phase_since >= RELAY_SETTLE_MS) {
        // Stored before the motor starts: a power cut from here on means the
        // saved position can no longer be trusted.
        g_prefs.putBool("moving", true);
        powerOn();
        g_motion = Motion::Moving;
        g_phase_since = now;
        g_last_tick = now;
        g_tick_remainder = 0;
        g_at_end = false;
      }
      return;

    case Motion::Moving: {
      track(now);
      blink(now);

      if (g_homing) {
        // One full down stroke plus the overrun into the end stop.
        if (now - g_phase_since >= g_down_ms + END_OVERRUN_MS) {
          g_position = 0;
          g_homing = false;
          stopRun(now);
          Serial.println("piston: homed at 0%");
        }
        return;
      }

      // Direction reversed while dragging: stop, then the Stopped state
      // starts a run the other way after the relay sequence.
      const bool at_end = g_up ? g_position >= FULL : g_position <= 0;
      const bool target_is_end = g_up ? g_target >= FULL : g_target <= 0;

      // Going to 0 % or 100 %: keep running END_OVERRUN_MS past the estimate,
      // into the end stop, then the position is exact again.
      if (target_is_end) {
        if (at_end) {
          if (!g_at_end) {
            g_at_end = true;
            g_end_since = now;
          } else if (now - g_end_since >= END_OVERRUN_MS) {
            g_position = g_up ? FULL : 0;
            stopRun(now);
          }
        }
        return;
      }

      const bool wants_up = g_target > g_position;
      const bool reached = g_up ? g_position >= g_target : g_position <= g_target;

      if (at_end || reached || wants_up != g_up) {
        stopRun(now);
      }
      return;
    }
  }
}

// --- Commands --------------------------------------------------------------------

static void applyDirection(uint8_t signalId) {
  // TODO: drive the real room indicator for `signalId` once it is wired.
  digitalWrite(PIN_STATUS_LED, signalId == 0 ? LOW : HIGH);
}

static void handleCommand() {
  uint8_t frame[ZUIL_MAX_FRAME];

  noInterrupts();
  uint8_t len = g_rx_len;
  for (uint8_t i = 0; i < len; i++) {
    frame[i] = g_rx[i];
  }
  g_command_pending = false;
  interrupts();

  if (!zuil_verify(frame, len)) {
    // Bad CRC: NACK and let the host retry rather than act on a corrupted byte.
    stageReply(ZUIL_RSP_NACK, nullptr, 0);
    return;
  }

  const uint8_t cmd = frame[1];
  const uint8_t payload_len = (uint8_t)(frame[0] - 2);

  switch (cmd) {
    case ZUIL_CMD_PING:
      stageReply(ZUIL_RSP_PONG, nullptr, 0);
      break;

    case ZUIL_CMD_SHOW_DIRECTION: {
      if (payload_len < 1) {
        stageReply(ZUIL_RSP_NACK, nullptr, 0);
        break;
      }
      const uint8_t signalId = frame[2];
      applyDirection(signalId);
      stageReply(ZUIL_RSP_ACK, &signalId, 1);
      break;
    }

    case ZUIL_CMD_CLEAR:
      applyDirection(0);
      stageReply(ZUIL_RSP_ACK, nullptr, 0);
      break;

    case ZUIL_CMD_READ_EVENT:
      stageReply(ZUIL_RSP_NO_EVENT, nullptr, 0);
      break;

    case ZUIL_CMD_SET_POSITION: {
      if (payload_len < 1) {
        stageReply(ZUIL_RSP_NACK, nullptr, 0);
        break;
      }
      uint8_t position = frame[2] > 100 ? 100 : frame[2];
      g_target = (int32_t)position * 10;
      stageReply(ZUIL_RSP_ACK, &position, 1);
      break;
    }

    case ZUIL_CMD_SET_TRAVEL_TIMES: {
      if (payload_len < 2) {
        stageReply(ZUIL_RSP_NACK, nullptr, 0);
        break;
      }
      const uint8_t up_s = frame[2];
      const uint8_t down_s = frame[3];
      if (up_s < MIN_TRAVEL_S || up_s > MAX_TRAVEL_S || down_s < MIN_TRAVEL_S ||
          down_s > MAX_TRAVEL_S) {
        stageReply(ZUIL_RSP_NACK, nullptr, 0);
        break;
      }
      g_up_ms = up_s * 1000UL;
      g_down_ms = down_s * 1000UL;
      g_prefs.putUChar("up_s", up_s);
      g_prefs.putUChar("down_s", down_s);
      Serial.printf("piston: travel times %us up, %us down\n", up_s, down_s);
      const uint8_t reply[2] = {up_s, down_s};
      stageReply(ZUIL_RSP_ACK, reply, 2);
      break;
    }

    default:
      stageReply(ZUIL_RSP_NACK, nullptr, 0);
      break;
  }
}

// --- Arduino entry points ----------------------------------------------------------

void setup() {
  // The relays dip the supply when they switch; the test program disabled the
  // brown-out reset for that reason, and so do we.
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);

  Serial.begin(115200);

  g_prefs.begin("zuil", false);
  g_up_ms = g_prefs.getUChar("up_s", DEFAULT_UP_S) * 1000UL;
  g_down_ms = g_prefs.getUChar("down_s", DEFAULT_DOWN_S) * 1000UL;
  Serial.printf("piston: travel times %lus up, %lus down\n",
                (unsigned long)(g_up_ms / 1000), (unsigned long)(g_down_ms / 1000));

  pinMode(PIN_RELAY_K1, OUTPUT);
  pinMode(PIN_RELAY_K3, OUTPUT);
  powerOff();
  digitalWrite(PIN_RELAY_K3, LOW);

  pinMode(PIN_LAMP_RED, OUTPUT);
  pinMode(PIN_LAMP_YELLOW, OUTPUT);
  pinMode(PIN_LAMP_GREEN, OUTPUT);
  pinMode(PIN_STATUS_LED, OUTPUT);
  digitalWrite(PIN_STATUS_LED, LOW);

  Wire.onReceive(onReceive);
  Wire.onRequest(onRequest);
  // 100 kHz: short wires and a slow clock are what make ESP32 slave mode behave.
  Wire.begin((uint8_t)ZUIL_I2C_ADDRESS, PIN_SDA, PIN_SCL, 100000);

  Serial.printf("zuil firmware ready at 0x%02X\n", ZUIL_I2C_ADDRESS);

  // Green for two seconds, as before.
  setLamp(false, false, true);
  delay(STARTUP_GREEN_MS);
  setLamp(false, false, false);

  // Last stop was clean: trust the stored position and stay put.
  const int16_t saved = g_prefs.getShort("pos", -1);
  const bool was_moving = g_prefs.getBool("moving", true);
  if (!was_moving && saved >= 0 && saved <= FULL) {
    g_position = saved;
    g_target = saved;
    Serial.printf("piston: resumed at ~%u%%, no homing\n", percent(g_position));
    return;
  }

  // Unknown (first boot, or power lost while moving): find 0 % by running down.
  g_position = FULL;  // assume the worst so the estimate never overshoots
  g_target = 0;
  g_homing = true;
  beginRun(false, millis());
  Serial.println("piston: homing down");
}

void loop() {
  if (g_command_pending) {
    handleCommand();
  }

  servicePiston(millis());
  delay(1);
}
