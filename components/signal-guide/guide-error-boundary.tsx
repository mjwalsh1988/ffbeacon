"use client";

import { Component, type ReactNode } from "react";

/**
 * Keeps a guide panel that failed to download or render from taking the page
 * with it: the panel sits in the root layout, which app/error.tsx does not
 * cover. Shows nothing itself; the mount decides what to say.
 */
export class GuideErrorBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
