import Image from 'next/image';
import type { CSSProperties } from 'react';

export function Brand({ style }: { style?: CSSProperties }) {
  return (
    <div className="brand" style={style}>
      <Image src="/icon1.png" width={26} height={26} alt="" unoptimized style={{ borderRadius: 6, flexShrink: 0 }} />
      LifeOS
    </div>
  );
}
