"use client";
import { useEffect } from "react";

export function MatchedRequestView({ requestId, companyId }: { requestId: string; companyId: string }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function onChange() {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      timer = setTimeout(() => {
        document.removeEventListener("visibilitychange", onChange);
        void fetch("/api/requests/" + encodeURIComponent(requestId) + "/matched-view", {
          method: "POST",
          headers: { "x-talepo-detail": "visible", "x-talepo-workspace": companyId },
        }).catch(() => undefined);
      }, 600);
    }
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, [requestId, companyId]);
  return null;
}
