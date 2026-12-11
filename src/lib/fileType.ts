/** Does the file really start like the type the browser claimed? Stops, say, a web page uploaded as "image/jpeg". */
export function looksLike(buf: Buffer, ext: string): boolean {
  const at = (o: number, s: string) => buf.subarray(o, o + s.length).toString("latin1") === s;
  switch (ext) {
    case "jpg": return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case "png": return at(0, "\x89PNG\r\n\x1a\n");
    case "webp": return at(0, "RIFF") && at(8, "WEBP");
    case "pdf": return at(0, "%PDF-");
    case "mp4": case "mov": return ["ftyp", "moov", "mdat", "wide", "free", "skip"].some((b) => at(4, b));
    case "doc": return at(0, "\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1");
    case "docx": return at(0, "PK\x03\x04");
    default: return false;
  }
}
