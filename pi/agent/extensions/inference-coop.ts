import type {
  ExtensionAPI,
  ExtensionContext,
} from "@mariozechner/pi-coding-agent";

// Fallback catalog (USD per 1M tokens) if live gateway pricing is unreachable
const FALLBACK_MODELS = [
  {
    id: "greenpt/glm-5.3",
    name: "GLM 5.3 (GreenPT)",
    reasoning: true,
    input: ["text"] as ("text" | "image")[],
    cost: { input: 0.5, output: 2.0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128000,
    maxTokens: 16384,
    currency: "EUR", // Converted to USD automatically using today's rate
  },
  {
    id: "tinfoil/glm-5.3",
    name: "GLM 5.3 (Tinfoil)",
    reasoning: true,
    input: ["text"] as ("text" | "image")[],
    cost: { input: 0.5, output: 2.0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128000,
    maxTokens: 16384,
    currency: "USD",
  },
];

export default function (pi: ExtensionAPI) {
  const baseUrl = (
    process.env.INFERENCE_COOP_BASE_URL || "https://inference.coop"
  ).replace(/\/v1\/?$/, "");
  const baseAllowance = Number(process.env.INFERENCE_COOP_ALLOWANCE || 15);

  let cachedUsdPerEur = 1.08; // Safe fallback if FX API is offline
  let lastRateDate = "";

  async function getUsdPerEur(): Promise<number> {
    const today = new Date().toISOString().slice(0, 10);
    if (lastRateDate === today) return cachedUsdPerEur;

    try {
      const res = await fetch("https://frankfurter.app");
      if (res.ok) {
        const data = await res.json();
        if (data?.rates?.USD) {
          cachedUsdPerEur = Number(data.rates.USD);
          lastRateDate = today;
        }
      }
    } catch {
      // Keep cached/fallback rate
    }
    return cachedUsdPerEur;
  }

  async function syncProviderModels() {
    const apiKey = process.env.INFERENCE_COOP_API_KEY;
    if (!apiKey) return;

    const usdPerEur = await getUsdPerEur();
    const headers = { Authorization: `Bearer ${apiKey}` };

    // Try fetching live model info from LiteLLM /model/info, fall back to local list
    let rawModels = FALLBACK_MODELS;
    try {
      const res = await fetch(`${baseUrl}/model/info`, { headers });
      if (res.ok) {
        const payload = await res.json();
        if (Array.isArray(payload?.data) && payload.data.length > 0) {
          rawModels = payload.data.map((entry: any) => {
            const info = entry.model_info ?? {};
            // LiteLLM stores per-token cost; Pi expects cost per 1M tokens
            const inPer1M = Number(info.input_cost_per_token ?? 0) * 1_000_000;
            const outPer1M =
              Number(info.output_cost_per_token ?? 0) * 1_000_000;
            const cacheReadPer1M =
              Number(info.cache_read_input_token_cost ?? 0) * 1_000_000;
            const cacheWritePer1M =
              Number(info.cache_creation_input_token_cost ?? 0) * 1_000_000;
            const isEur = String(info.currency ?? "").toUpperCase() === "EUR";

            return {
              id: entry.model_name,
              name: entry.model_name,
              reasoning: Boolean(info.supports_reasoning),
              input: info.supports_vision ? ["text", "image"] : ["text"],
              cost: {
                input: inPer1M,
                output: outPer1M,
                cacheRead: cacheReadPer1M,
                cacheWrite: cacheWritePer1M,
              },
              contextWindow: Number(
                info.max_input_tokens ?? info.max_tokens ?? 128000,
              ),
              maxTokens: Number(info.max_output_tokens ?? 16384),
              currency: isEur ? "EUR" : "USD",
            };
          });
        }
      }
    } catch {
      // Use FALLBACK_MODELS
    }

    // Normalize any EUR-denominated model prices to USD for Pi's native cost tracker
    const normalizedModels = rawModels.map(({ currency, cost, ...rest }) => {
      const multiplier = currency === "EUR" ? usdPerEur : 1;
      return {
        ...rest,
        cost: {
          input: Number((cost.input * multiplier).toFixed(6)),
          output: Number((cost.output * multiplier).toFixed(6)),
          cacheRead: Number((cost.cacheRead * multiplier).toFixed(6)),
          cacheWrite: Number((cost.cacheWrite * multiplier).toFixed(6)),
        },
      };
    });

    pi.registerProvider("inference-coop", {
      baseUrl: `${baseUrl}/v1`,
      apiKey: "INFERENCE_COOP_API_KEY",
      api: "openai-completions",
      models: normalizedModels,
    });
  }

  async function fetchCoopBalance() {
    const apiKey = process.env.INFERENCE_COOP_API_KEY;
    if (!apiKey) throw new Error("INFERENCE_COOP_API_KEY is not set");
    const headers = { Authorization: `Bearer ${apiKey}` };

    const keyRes = await fetch(`${baseUrl}/key/info`, { headers });
    if (!keyRes.ok) throw new Error(`/key/info HTTP ${keyRes.status}`);
    const keyData = await keyRes.json();
    const teamId = keyData?.info?.team_id;
    if (!teamId) throw new Error("No team_id returned by /key/info");

    const teamRes = await fetch(
      `${baseUrl}/team/info?team_id=${encodeURIComponent(teamId)}`,
      { headers },
    );
    if (!teamRes.ok) throw new Error(`/team/info HTTP ${teamRes.status}`);
    const teamData = await teamRes.json();
    const info = teamData?.team_info ?? teamData;

    const spendUsd = Number(info.spend ?? 0);
    const capUsd = Number(info.max_budget ?? baseAllowance);
    const resetAt = info.budget_reset_at
      ? new Date(info.budget_reset_at).toLocaleDateString()
      : "unknown";

    const allowanceCap = Math.min(capUsd, baseAllowance);
    const allowanceSpent = Math.min(spendUsd, allowanceCap);
    const packCap = Math.max(0, capUsd - baseAllowance);
    const packSpent = Math.max(0, spendUsd - allowanceCap);

    return {
      spendUsd,
      capUsd,
      allowanceSpent,
      allowanceCap,
      packSpent,
      packCap,
      resetAt,
    };
  }

  async function refreshStatus(ctx: ExtensionContext) {
    if (!process.env.INFERENCE_COOP_API_KEY) return;
    try {
      const b = await fetchCoopBalance();
      const remUsd = Math.max(0, b.capUsd - b.spendUsd);
      ctx.ui.setStatus("coop-usage", `$${remUsd.toFixed(2)} left`);
    } catch {
      ctx.ui.setStatus("coop-usage", "err");
    }
  }

  pi.on("session_start", async (_event, ctx) => {
    await syncProviderModels();
    await refreshStatus(ctx);
  });

  pi.on("turn_end", async (_event, ctx) => {
    await refreshStatus(ctx);
  });

  pi.registerCommand("coop-usage", {
    description: "Show inference.coop allowance and credit pack spend in USD",
    handler: async (_args, ctx) => {
      try {
        const b = await fetchCoopBalance();
        await refreshStatus(ctx);

        const lines = [
          `Inference Coop Usage (Resets: ${b.resetAt})`,
          `• Monthly Allowance: $${b.allowanceSpent.toFixed(2)} / $${b.allowanceCap.toFixed(2)}`,
        ];
        if (b.packCap > 0) {
          lines.push(
            `• Credit Packs:      $${b.packSpent.toFixed(2)} / $${b.packCap.toFixed(2)}`,
          );
        }
        lines.push(
          `• Total Cycle Spend: $${b.spendUsd.toFixed(2)} / $${b.capUsd.toFixed(2)}`,
        );

        ctx.ui.notify(lines.join("\n"), "info");
      } catch (err: any) {
        ctx.ui.notify(`inference.coop usage error: ${err.message}`, "error");
      }
    },
  });
}
