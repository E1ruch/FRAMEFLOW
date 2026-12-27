import type { VideoModel } from "./api";

const labels: Record<string, string> = {
  "x-ai/grok-imagine-video-1.5-lite": "Grok 1.5 Lite",
  "x-ai/grok-imagine-video": "Grok Imagine",
  "alibaba/happywan": "HappyWan",
  "bytedance/seedance-2.6-flash": "Seedance 2.6 Flash",
  "bytedance/seedance-2.5": "Seedance 2.5",
};

export function shortName(model: VideoModel) {
  return labels[model.id] || model.name.replace(/^[^:]+:\s*/, "");
}

export function ModelIcon({ id }: { id: string }) {
  const family = id.split("/")[0];
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect width="24" height="24" rx="7" fill="#23252a" />
      <g
        stroke="white"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {family === "x-ai" ? (
          <>
            <path d="M17.8 9A6.4 6.4 0 0 1 8 17.1M6.3 14.8A6.4 6.4 0 0 1 16 6.9" />
            <path
              d="M4 20 12.5 9.8 20 4l-6.2 8.3Z"
              fill="white"
              stroke="none"
            />
          </>
        ) : family === "alibaba" ? (
          <path d="m4 10 3 6 4-9 3 9 4-9m-1 9 3-6" />
        ) : family === "bytedance" ? (
          <path d="M5 10v6m4.6-10v12m4.7-10v8M19 5v9" strokeWidth="2.7" />
        ) : (
          <path d="m9 6 9 6-9 6Z" />
        )}
      </g>
    </svg>
  );
}
