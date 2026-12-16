import type { ReactNode } from "react";
import "./messages.css";
import "./thread.css";

export default function MessagesLayout({ children }: { children: ReactNode }) {
  return <div className="tm-workspace">{children}</div>;
}
