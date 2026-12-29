import { crc32 } from 'node:zlib';

// Files are stored as they are: uploads are mostly images and PDFs, which hardly shrink.
// shortcut: plain zip stops at 4 GB and 65,535 files, and fails loudly there; switch to zip64 when someone gets near it.
export class Zip {
  private offset = 0;
  private readonly index: Buffer[] = [];

  *add(name: string, bytes: Buffer) {
    const utf8 = Buffer.from(name);
    // Version 2.0, UTF-8 names, not compressed, dated 1 January 1980 (the format's zero).
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x800, 2);
    common.writeUInt16LE(0x21, 8);
    common.writeUInt32LE(crc32(bytes), 10);
    common.writeUInt32LE(bytes.length, 14);
    common.writeUInt32LE(bytes.length, 18);
    common.writeUInt16LE(utf8.length, 22);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    common.copy(entry, 6);
    entry.writeUInt32LE(this.offset, 42);
    this.index.push(entry, utf8);
    this.offset += 30 + utf8.length + bytes.length;
    yield Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, utf8]);
    yield bytes;
  }

  end() {
    const index = Buffer.concat(this.index);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.index.length / 2, 8);
    end.writeUInt16LE(this.index.length / 2, 10);
    end.writeUInt32LE(index.length, 12);
    end.writeUInt32LE(this.offset, 16);
    return Buffer.concat([index, end]);
  }
}
