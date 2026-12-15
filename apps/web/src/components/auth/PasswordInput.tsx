"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";

type PasswordInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
> & {
  inputClassName?: string;
  wrapClassName?: string;
};

export function PasswordInput({
  inputClassName = "",
  wrapClassName = "relative",
  className,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const fieldName = props.id === "confirmPassword" ? "Şifre tekrarını" : props.id === "newPassword" ? "Yeni şifreyi" : "Şifreyi";
  const fieldClass = `${inputClassName || className || ""} pr-12`.trim();

  return (
    <div className={wrapClassName}>
      <input {...props} type={visible ? "text" : "password"} className={fieldClass} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={`${fieldName} ${visible ? "gizle" : "göster"}`}
        aria-controls={props.id}
        className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-black/65 focus-visible:ring-2 focus-visible:ring-teal-700 transition hover:bg-black/[0.04] hover:text-black/70"
      >
        {visible ? (
          <EyeOff className="h-4 w-4" strokeWidth={1.75} />
        ) : (
          <Eye className="h-4 w-4" strokeWidth={1.75} />
        )}
      </button>
    </div>
  );
}
