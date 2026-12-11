"use client";

import { useId, useLayoutEffect, useState } from "react";

export interface PasswordInputProps {
  id?: string;
  name: string;
  label: string;
  autoComplete?: string;
  placeholder?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  disabled?: boolean;
}

export function PasswordInput({
  id,
  name,
  label,
  autoComplete = "current-password",
  placeholder = "Enter password",
  required = true,
  error,
  hint,
  disabled = false,
}: PasswordInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState("");

  // Next.js 16 `<Activity>` retains client state when hiding routes; clear
  // sensitive password values and visibility toggles whenever the route hides.
  useLayoutEffect(() => {
    return () => {
      setValue("");
      setVisible(false);
    };
  }, []);

  const describedBy = [hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div>
      <label
        htmlFor={inputId}
        className="block text-sm font-medium text-foreground"
      >
        {label}
      </label>
      <div className="relative mt-1.5">
        <input
          id={inputId}
          name={name}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy || undefined}
          className={`w-full rounded-xl border bg-background px-3.5 py-2.5 pr-20 text-sm text-foreground placeholder:text-foreground-muted/60 shadow-2xs transition focus:outline-2 focus:outline-offset-0 ${
            error
              ? "border-[#C94B38] focus:outline-[#C94B38]"
              : "border-foreground/15 focus:border-foreground/40 focus:outline-foreground/30"
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-pressed={visible}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          className="absolute inset-y-1.5 right-1.5 inline-flex items-center rounded-lg px-2.5 text-xs font-medium text-foreground-muted transition hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-foreground"
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {hint && !error ? (
        <p id={hintId} className="mt-1.5 text-xs text-foreground-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium text-[#B83B28]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
