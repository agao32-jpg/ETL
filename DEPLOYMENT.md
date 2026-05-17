# Deployment Guide

Use Render or Railway for this app. It needs a Node server because PDF extraction calls Qwen/DashScope from the backend and must keep the API key private.

## Recommended: Render

1. Push this project to a private or public GitHub repository.
2. Open Render and create a new Web Service from that repository.
3. Use these settings:

```text
Environment: Node
Build Command: node scripts/generate-samples.js
Start Command: node server.js
Health Check Path: /api/health
```

4. Add environment variables:

```text
AI_PROVIDER=qwen
DASHSCOPE_API_KEY=your_dashscope_key
QWEN_MODEL=qwen-doc-turbo
QWEN_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
```

5. Deploy and open:

```text
https://your-render-service.onrender.com/api/health
```

The response should show:

```json
{
  "ok": true,
  "provider": "qwen",
  "model": "qwen-doc-turbo",
  "liveExtractionAvailable": true
}
```

6. Send HR the Render app URL:

```text
https://your-render-service.onrender.com
```

## Important

- Do not commit `.env`.
- Keep `DASHSCOPE_API_KEY` only in the hosting platform's environment variables.
- Turn off `Use demo extraction` in the app when testing real PDF extraction.
- If the first request on Render free tier is slow, wait for the service to wake up and retry.
