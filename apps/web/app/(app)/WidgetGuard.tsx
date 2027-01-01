'use client';
import { Component, type ReactNode } from 'react';

/** A widget that breaks shows this in its own place, so the rest of Home keeps working. */
export class WidgetGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render() {
    return this.state.broken
      ? <section className="card widget"><p className="sub">This widget stopped working. Reload the page, or pick another style for it in Customize.</p></section>
      : this.props.children;
  }
}
