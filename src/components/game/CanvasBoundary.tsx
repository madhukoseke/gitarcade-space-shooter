"use client";

import { useEffect } from "react";
import { catchError, type ErrorInfo } from "next/error";
import { reportClientError } from "@/lib/telemetry/reportError";

interface Props {
  /** Called once when the canvas throws, for example when WebGL can't start. */
  onFail: (error: unknown) => void;
}

function Failed({ onFail, error }: Props & { error: unknown }) {
  useEffect(() => {
    console.error("[commitfall] 3D view failed", error);
    reportClientError("canvas", error);
    onFail(error);
  }, [error, onFail]);
  return null;
}

function Fallback(props: Props, { error }: ErrorInfo) {
  return <Failed onFail={props.onFail} error={error} />;
}

/**
 * Error boundary around the WebGL canvas. A renderer failure stays inside it,
 * so the page can show its own fallback instead of a full-page error.
 */
export const CanvasBoundary = catchError(Fallback);
