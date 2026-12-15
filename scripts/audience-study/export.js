// Write a small archive of UTF-8 JSON tasks with ASCII filenames. A single
// download avoids browser blocks on multiple individual downloads from file://.
globalThis.taskZip = (files) => {
  const out = [],
    directory = [],
    encode = (s) => new TextEncoder().encode(s)
  const u16 = (n) => [n & 255, (n >> 8) & 255],
    u32 = (n) => [...u16(n), ...u16(n >>> 16)]
  let offset = 0
  for (const [name, data] of Object.entries(files)) {
    const label = encode(name)
    const bytes = encode(JSON.stringify(data, null, 2))
    let crc = -1
    for (const byte of bytes) {
      crc ^= byte
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    const fields = [
      ...u16(20),
      ...u16(2048),
      ...u16(0),
      ...u16(0),
      ...u16(33),
      ...u32(~crc),
      ...u32(bytes.length),
      ...u32(bytes.length),
      ...u16(label.length),
      ...u16(0),
    ]
    const header = new Uint8Array([...u32(0x04034b50), ...fields, ...label])
    out.push(header, bytes)
    directory.push(
      ...u32(0x02014b50),
      ...u16(20),
      ...fields,
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(offset),
      ...label,
    )
    offset += header.length + bytes.length
  }
  const count = Object.keys(files).length
  return new Blob(
    [
      ...out,
      new Uint8Array(directory),
      new Uint8Array([
        ...u32(0x06054b50),
        ...u32(0),
        ...u16(count),
        ...u16(count),
        ...u32(directory.length),
        ...u32(offset),
        ...u16(0),
      ]),
    ],
    { type: 'application/zip' },
  )
}
