'use client';
import { useState } from 'react';

// A number that rolls up when it grows and down when it shrinks.
export function Roll({ value, text = String(value), className = '', style }: { value: number; text?: string; className?: string; style?: React.CSSProperties }) {
  const [last, setLast] = useState({ value, dir: '' });
  if (last.value !== value) setLast({ value, dir: value > last.value ? 'up' : 'down' });
  return <span className={`roll ${className}`} style={style}><span key={text} className={last.dir}>{text}</span></span>;
}
