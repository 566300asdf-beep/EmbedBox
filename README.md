# EmbedBox — Full-Stack Developer IT-Tools for Embedded Engineers

An open, self-hostable developer workbench tailored for embedded software, firmware, and automotive engineers. Built with React, TypeScript, Tailwind CSS, Express, and SQLite (`sql.js`).

All engineering tools are **open immediately with zero login barrier** (with browser `localStorage` presets). An optional **Administrator Mode** unlocks SQLite cloud preset synchronization, JSON backup/restore, and an admin-isolated Private Vault for personal debugging commands and snippets.

---

## Core Features

1. **Register & Bitfield Inspector (`/tools/register`)**
   - Interactive `8 / 16 / 32 / 64-bit` `BigInt` bit matrix (zero precision loss), click-to-toggle bits, endian byte swap, and IEEE 754 `float32` live view.
   - Built-in templates: `ARM Cortex-M SysTick->CTRL`, `STM32F4 USART_CR1`, `STM32 GPIOx_MODER`, `CAN 2.0B J1939 Extended ID`, and `IEEE 754 Float32`.
   - Custom named bitfields, `[MSB:LSB]` slice extraction, and one-click C mask & macro header (`.h`) generation.

2. **CRC & Checksum Calculator (`/tools/crc`)**
   - 12 built-in presets including `CRC-8`, `CRC-8/MAXIM (1-Wire)`, `CRC-8/SENSIRION`, `CRC-16/MODBUS`, `CRC-16/CCITT-FALSE`, `CRC-16/XMODEM`, `CRC-32 (IEEE 802.3)`, and `CRC-32/MPEG-2 (STM32 Hardware)`.
   - Full custom parameters (`Width / Poly / Init / RefIn / RefOut / XorOut`), Big/Little-Endian wire frames, and lightweight checksums (`SUM-8`, `XOR-8`, `1's/2's Comp`, `Fletcher-16`).
   - Instant zero-dependency C99 **256-entry lookup table** and **bitwise** code generation (`.c`).

3. **CAN / CAN-FD Signal Codec (`/tools/can`)**
   - Intel (`@1`) and Motorola (`@0` Vector DBC MSB) byte orders, `8–64` byte CAN-FD frames, 11/29-bit IDs, and `BigInt` 64-bit signal packing/unpacking.
   - Interactive CANdb++ bit matrix, overlapping bit conflict detection, live bidirectional raw/physical/enum editing, `cansend` frame copy, Vector `.dbc` import/export, and portable C99 codec `.h` generation.

4. **Hardware Peripheral & Circuit Calculator (`/tools/hardware`)**
   - **MCU Timer PSC / ARR Solver**: 16/32-bit counters, arbitrary integer or power-of-2 (`2^k`) prescaler modes, PWM bit resolution, and STM32 HAL / MFT init codegen.
   - **UART Baudrate & Clock Drift Analyzer**: 16x/8x oversampling, STM32 fractional BRR, oscillator drift budgeting, and LIN/UART protocol tolerance pass/fail table.
   - **E24 Voltage Divider Matcher**: Standard E24 resistor pairs with error, quiescent current, power dissipation, and Thevenin ADC source impedance.
   - **ADC & NTC Thermistor + C LUT**: Pull-up/pull-down bidirectional conversion and float-free fixed-point (`0.1°C`) C lookup table + linear interpolation generator.

5. **Embedded Asset & Firmware Converter (`/tools/assets`)**
   - **Image to C Array**: SSD1306/SH1106 vertical page, horizontal MSB/LSB, RGB565 Big/Little-Endian with thresholding, inversion, Floyd-Steinberg dithering, and live pixel display preview.
   - **Bin / Intel HEX Tool**: Import `.hex` (records `00/01/02/04`) or `.bin`, slice regions, preview Hex + ASCII dump, and export as `const uint8_t[]`, `.hex`, or `.bin`.

6. **WaveDrom Digital Timing Editor (`/tools/wavedrom`)**
   - Built-in SPI, I2C, UART 8N1, Complementary PWM with Dead-Time, and DMA handshake templates with safe relaxed JSON parsing (single quotes, unquoted keys, comments — no `eval`).
   - Multiple themes (`dark`, `default`, `narrow`, `lowkey`), live zoom, and crisp `.svg` / `2× .png` export.

7. **PDF ↔ Word Local Converter (`/tools/doc-convert`)**
   - 100% browser-side in-memory conversion with zero server uploads and offline CJK `cmaps`.
   - Supports PDF → Word (Editable Text / High-Fidelity Layout) and Word (`.docx`) → PDF (one-click image PDF / native vector print-to-PDF).

8. **Global Command Palette (`Ctrl + K` / `Cmd + K`)**
   - Instant fuzzy search across all tools, saved presets, private snippets, and quick actions.

9. **Open Public Access + Optional Admin Cloud Sync (`/vault`)**
   - **Public Mode (No Login Required)**: Immediate access to all 7 engineering tools with browser `localStorage` presets.
   - **Administrator Mode**: PBKDF2-SHA512 password hashing + HMAC-SHA256 `HttpOnly` cookie session unlocking SQLite cloud preset sync, full JSON backup/restore, and the Private Vault (`/api/sync/*` and `/api/vault/*` strictly enforce `401/403` isolation).

---

## Quick Start

### Prerequisites
- Node.js `>= 20`
- npm `>= 10`

### Local Development & Build

```bash
# 1. Install frontend and backend dependencies
npm run install:all

# 2. (Optional) Configure environment variables
cp .env.example .env

# 3. Run unit tests (CRC, Register, CAN/DBC, Hardware Calc, Asset/HEX, WaveDrom, DocConverter)
npm run test

# 4. Build frontend & backend production bundles
npm run build

# 5. Start the integrated server (serves API + built frontend on PORT=3000)
npm run start
```

### Docker Deployment Example

```yaml
services:
  embedbox:
    image: node:20-alpine
    container_name: embedbox
    restart: unless-stopped
    working_dir: /app/backend
    command: ["node", "dist/server.js"]
    env_file:
      - ./.env
    environment:
      HOST: "0.0.0.0"
      PORT: "3000"
      NODE_ENV: "production"
      DATA_DIR: "/data"
    volumes:
      - ./app:/app:ro
      - ./data:/data
    ports:
      - "3000:3000"
```

Health check endpoint: `GET /api/health` → `200 OK`

---

## Configuration (`.env`)

| Variable | Default | Description |
|---|---|---|
| `HOST` | `0.0.0.0` | Server listen address |
| `PORT` | `3000` | Server HTTP port |
| `NODE_ENV` | `development` | Set to `production` behind HTTPS proxy |
| `APP_DOMAIN` | `localhost` | Display hostname shown in the UI and health check |
| `ADMIN_USERNAME` | `admin` | Default administrator username |
| `ADMIN_PASSWORD` | `embedbox2026` | Initial administrator password (change before public exposure!) |
| `JWT_SECRET` | *(auto-generated)* | HMAC-SHA256 session signing key (`>= 32` random hex chars) |
| `DATA_DIR` | `./data` | Directory for `it-tools.sqlite` persistence |
| `COOKIE_SECURE` | `false` | Set `true` when serving over HTTPS |

---

## License

MIT
