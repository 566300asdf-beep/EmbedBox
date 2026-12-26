export type ToolAccessLevel = 'public' | 'private';

export interface ToolDefinition {
  id: string;
  path: string;
  name: string;
  shortName: string;
  englishName: string;
  category: 'Embedded Core' | 'Hardware & Assets' | 'Documents' | 'Private Space';
  access: ToolAccessLevel;
  description: string;
  keywords: string[];
  badge?: string;
}

export const TOOLS_REGISTRY: ToolDefinition[] = [
  {
    id: 'register-editor',
    path: '/tools/register',
    name: 'Register & Bitfield Inspector',
    shortName: 'Register & Bits',
    englishName: '8/16/32/64-bit Visual Bitfield Editor',
    category: 'Embedded Core',
    access: 'public',
    description:
      'Interactive 8/16/32/64-bit matrix, bit-slice extraction, named register templates, and C mask macro code generation.',
    keywords: ['register', 'bit', 'bitfield', 'stm32', 'cortex', 'mask', 'hex', 'bin', 'ieee754', 'endian'],
    badge: '64-bit',
  },
  {
    id: 'crc-calculator',
    path: '/tools/crc',
    name: 'CRC & Checksum Calculator',
    shortName: 'CRC & Checksum',
    englishName: 'CRC-8/16/32 + C99 Code Generator',
    category: 'Embedded Core',
    access: 'public',
    description:
      'Custom CRC-8/16/32 parameters with Modbus, XMODEM, and STM32 presets, plus instant C99 lookup-table and bitwise codegen.',
    keywords: ['crc', 'crc8', 'crc16', 'crc32', 'modbus', 'xmodem', 'checksum', 'fletcher', 'stm32', 'table'],
    badge: 'C Code',
  },
  {
    id: 'can-codec',
    path: '/tools/can',
    name: 'CAN / CAN-FD Signal Codec',
    shortName: 'CAN / DBC Codec',
    englishName: 'CAN / CAN-FD & Vector DBC Toolkit',
    category: 'Embedded Core',
    access: 'public',
    description:
      'Intel/Motorola byte order, 64-byte CAN-FD bit matrix, physical/raw conversion, Vector DBC import/export, and C99 pack/unpack codegen.',
    keywords: ['can', 'canfd', 'dbc', 'intel', 'motorola', 'j1939', 'bms', 'vcu', 'adas', 'candump', 'automotive'],
    badge: 'CAN-FD / DBC',
  },
  {
    id: 'hardware-calc',
    path: '/tools/hardware',
    name: 'Hardware Peripheral & Circuit Calculator',
    shortName: 'Hardware & MCU',
    englishName: 'MCU Timer / UART / E24 / NTC',
    category: 'Hardware & Assets',
    access: 'public',
    description:
      'MCU Timer PSC/ARR solver, UART baud-rate & clock drift error analyzer, E24 voltage divider matcher, and NTC C LUT generator.',
    keywords: ['timer', 'psc', 'arr', 'pwm', 'uart', 'baud', 'lin', 'e24', 'divider', 'adc', 'ntc', 'thermistor'],
    badge: '4-in-1',
  },
  {
    id: 'asset-converter',
    path: '/tools/assets',
    name: 'Embedded Asset & Firmware Converter',
    shortName: 'Assets & HEX',
    englishName: 'OLED / RGB565 & Intel HEX Tool',
    category: 'Hardware & Assets',
    access: 'public',
    description:
      'Convert images to SSD1306 monochrome or RGB565 C arrays with dithering preview, and convert or slice Intel HEX and raw .bin firmware.',
    keywords: ['oled', 'lcd', 'ssd1306', 'rgb565', 'bitmap', 'image', 'hex', 'bin', 'firmware', 'ihex', 'dither'],
    badge: 'OLED / HEX',
  },
  {
    id: 'wavedrom-editor',
    path: '/tools/wavedrom',
    name: 'WaveDrom Digital Timing Editor',
    shortName: 'WaveDrom Timing',
    englishName: 'Interactive Digital Waveform Studio',
    category: 'Hardware & Assets',
    access: 'public',
    description:
      'Live vector rendering for SPI, I2C, UART, PWM, and DMA timing diagrams with multiple themes and crisp SVG/2x PNG export.',
    keywords: ['wavedrom', 'timing', 'wave', 'waveform', 'spi', 'i2c', 'uart', 'pwm', 'dma', 'svg', 'png'],
    badge: 'SVG / PNG',
  },
  {
    id: 'doc-convert',
    path: '/tools/doc-convert',
    name: 'PDF ↔ Word Local Converter',
    shortName: 'PDF ↔ Word',
    englishName: 'Client-Side PDF & .docx Converter',
    category: 'Documents',
    access: 'public',
    description:
      '100% browser-side conversion with zero server uploads: editable or high-fidelity PDF to .docx, and WYSIWYG or vector-print .docx to PDF.',
    keywords: ['pdf', 'word', 'docx', 'convert', 'document', 'print', 'local', 'offline'],
    badge: 'Local Only',
  },
  {
    id: 'private-vault',
    path: '/vault',
    name: 'Private Vault & Cloud Sync',
    shortName: 'Private Vault',
    englishName: 'Admin-Only Snippets & Cloud Backup',
    category: 'Private Space',
    access: 'private',
    description:
      'Admin-isolated workspace for personal debugging commands, C snippets, cloud-synced tool presets, and full JSON backup/restore.',
    keywords: ['vault', 'private', 'sync', 'cloud', 'snippet', 'udev', 'openocd', 'backup', 'admin'],
    badge: 'Admin Only',
  },
];

export function findToolById(id: string): ToolDefinition | undefined {
  return TOOLS_REGISTRY.find((t) => t.id === id);
}
