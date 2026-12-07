import type { ResolvedRegion } from "@/lib/region";
import { userFacingErrorKey } from "@/lib/userFacingError";
import { useLangStore } from "@/stores/langStore";
import type { LocalBackend, LocalModel } from "@/types/config";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { Row } from "./shared";

interface LocalStatus {
  runtime_packaged: boolean;
  model_state: string;
  model_bytes: number;
  model_expected_bytes: number;
  download_progress: number;
  server_state: string;
  active_model: string | null;
  endpoint: string | null;
  last_error: string | null;
}

interface LocalModelProgress {
  model_id: string;
  downloaded: number;
  total: number;
  progress: number;
  done: boolean;
  error: string | null;
}

export function LocalModelManager({ model, region }: { model: LocalModel; region: ResolvedRegion }) {
  const { t } = useLangStore();
  const [status, setStatus] = useState<LocalStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const refreshStatus = async () => {
    const seq = ++requestSeq.current;
    try {
      const s = await invoke<LocalStatus>("get_local_status", { model });
      if (seq === requestSeq.current) setStatus(s);
    } catch (e) {
      console.error("Failed to get local status:", e);
    }
  };

  useEffect(() => {
    void refreshStatus();
    const unlisten = listen<LocalModelProgress>("local-model-progress", (event) => {
      if (event.payload.model_id !== model) return;
      setProgress(event.payload.progress);
      setDownloading(!event.payload.done);
      if (event.payload.error) {
        console.error("Local model download failed:", event.payload.error);
        setError(t("error_local_operation"));
      }
      if (event.payload.done) void refreshStatus();
    });
    return () => {
      requestSeq.current += 1;
      void unlisten.then((stop) => stop());
    };
  }, [model]);

  const handleDownload = async () => {
    setDownloading(true);
    setProgress(0);
    setError(null);
    try {
      await invoke("download_local_model", { modelId: model, region });
      await refreshStatus();
    } catch (e) {
      console.error("Local model download failed:", e);
      setError(t(userFacingErrorKey(e, "local")));
    } finally {
      setDownloading(false);
    }
  };

  const handleDelete = async () => {
    try {
      await invoke("delete_local_model", { modelId: model });
      await refreshStatus();
    } catch (e) {
      console.error("Local model delete failed:", e);
      setError(t(userFacingErrorKey(e, "local")));
    }
  };

  const handleCancel = async () => {
    try {
      await invoke("cancel_local_model_download");
    } catch (e) {
      console.error("Cancel failed:", e);
    }
  };

  const isDownloaded = status?.model_state === "ready";
  const downloadedBytes = status?.model_bytes ?? 0;

  return (
    <div className="ml-4 mt-2 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {isDownloaded
            ? `${t("local_model_ready")} (${(downloadedBytes / 1073741824).toFixed(1)} GB)`
            : downloading
            ? `${t("local_model_downloading")} ${(progress * 100).toFixed(0)}%`
            : t("local_model_not_downloaded")}
        </span>
      </div>

      {downloading && (
        <div className="w-full bg-slate-200 dark:bg-slate-700 rounded h-2">
          <div
            className="bg-brand-indigo h-2 rounded transition-all"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}

      <div className="flex gap-2">
        {!isDownloaded && !downloading && (
          <button
            className="px-3 py-1 text-xs bg-brand-indigo hover:bg-indigo-600 text-white rounded"
            onClick={handleDownload}
          >
            {t("local_download_btn")}
          </button>
        )}
        {downloading && (
          <button
            className="px-3 py-1 text-xs bg-rose-500 hover:bg-rose-600 text-white rounded"
            onClick={handleCancel}
          >
            {t("local_cancel_btn")}
          </button>
        )}
        {isDownloaded && (
          <button
            className="px-3 py-1 text-xs bg-rose-500 hover:bg-rose-600 text-white rounded"
            onClick={handleDelete}
          >
            {t("local_delete_btn")}
          </button>
        )}
      </div>

      {error && <p className="text-xs text-rose-500">{error}</p>}
    </div>
  );
}

export function LocalRuntimeStatus({ backend, model }: { backend: LocalBackend; model: LocalModel }) {
  const { t } = useLangStore();
  const [status, setStatus] = useState<LocalStatus | null>(null);
  const [testing, setTesting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testIsError, setTestIsError] = useState(false);
  const lastLoggedRuntimeError = useRef<string | null>(null);
  const requestSeq = useRef(0);

  const refreshStatus = async () => {
    const seq = ++requestSeq.current;
    try {
      const s =
        backend === "bundled_llama_cpp"
          ? await invoke<LocalStatus>("get_local_status", { model })
          : await invoke<LocalStatus>("get_local_status");
      if (seq === requestSeq.current) setStatus(s);
    } catch (e) {
      console.error("Failed to get local status:", e);
    }
  };

  useEffect(() => {
    void refreshStatus();
    const interval = setInterval(refreshStatus, 5000);
    const unlisten = listen<LocalModelProgress>("local-model-progress", (event) => {
      if (event.payload.done && event.payload.model_id === model) {
        void refreshStatus();
      }
    });
    return () => {
      requestSeq.current += 1;
      clearInterval(interval);
      void unlisten.then((stop) => stop());
    };
  }, [backend, model]);

  useEffect(() => {
    if (status?.last_error && status.last_error !== lastLoggedRuntimeError.current) {
      console.error("Local runtime reported an error:", status.last_error);
      lastLoggedRuntimeError.current = status.last_error;
    }
  }, [status?.last_error]);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    setTestIsError(false);
    try {
      const result = await invoke<string>("test_local_runtime");
      setTestResult(result);
    } catch (e) {
      console.error("Local runtime test failed:", e);
      setTestResult(t(userFacingErrorKey(e, "local")));
      setTestIsError(true);
    } finally {
      setTesting(false);
    }
  };

  const handleStart = async () => {
    setStarting(true);
    setTestResult(null);
    setTestIsError(false);
    try {
      await invoke(
        "start_local_runtime",
        backend === "bundled_llama_cpp" ? { model } : undefined,
      );
      await refreshStatus();
    } catch (e) {
      console.error("Local runtime start failed:", e);
      setTestResult(t(userFacingErrorKey(e, "local")));
      setTestIsError(true);
      await refreshStatus();
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async () => {
    try {
      await invoke("stop_local_runtime");
      await refreshStatus();
    } catch (e) {
      console.error("Stop failed:", e);
    }
  };

  const stateColor: Record<string, string> = {
    stopped: "text-slate-400",
    starting: "text-amber-500",
    healthy: "text-emerald-500",
    stopping: "text-amber-500",
    failed: "text-rose-500",
  };

  return (
    <div className="mt-4 border-t border-slate-200 dark:border-slate-700/50 pt-3 space-y-2">
      <Row label={t("local_status_runtime")}>
        <span className={`text-sm ${stateColor[status?.server_state ?? "stopped"]}`}>
          {t(`local_server_${status?.server_state ?? "stopped"}` as any)}
        </span>
      </Row>

      {status?.active_model && (
        <Row label={t("local_active_model")}>
          <span className="text-sm text-slate-600 dark:text-slate-300">{status.active_model}</span>
        </Row>
      )}

      {status?.endpoint && (
        <Row label={t("local_endpoint")}>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">{status.endpoint}</span>
        </Row>
      )}

      {status?.last_error && (
        <div className="text-xs text-rose-500 bg-rose-50 dark:bg-rose-900/20 p-2 rounded">
          {t(userFacingErrorKey(status.last_error, "local"))}
        </div>
      )}

      {backend === "bundled_llama_cpp" && status && !status.runtime_packaged && (
        <div className="text-xs text-rose-500 bg-rose-50 dark:bg-rose-900/20 p-2 rounded">
          {t("local_runtime_missing")}
        </div>
      )}

      <div className="flex gap-2">
        {backend === "bundled_llama_cpp" &&
          status?.runtime_packaged &&
          status.model_state === "ready" &&
          (status.server_state === "stopped" || status.server_state === "failed") && (
            <button
              className="px-3 py-1 text-xs bg-brand-indigo hover:bg-indigo-600 text-white rounded disabled:opacity-50"
              onClick={handleStart}
              disabled={starting}
            >
              {starting ? t("local_starting_btn") : t("local_start_btn")}
            </button>
          )}
        <button
          className="px-3 py-1 text-xs bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded"
          onClick={handleTest}
          disabled={testing || (backend === "bundled_llama_cpp" && status?.server_state !== "healthy")}
        >
          {testing ? t("local_testing_btn") : t("local_test_btn")}
        </button>
        {status?.server_state === "healthy" && (
          <button
            className="px-3 py-1 text-xs bg-rose-500 hover:bg-rose-600 text-white rounded"
            onClick={handleStop}
          >
            {t("local_stop_btn")}
          </button>
        )}
      </div>

      {testResult && (
        <p className={`text-xs ${testIsError ? "text-rose-500" : "text-emerald-500"}`}>
          {testResult}
        </p>
      )}
    </div>
  );
}
