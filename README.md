# Nikasha

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-2337c6)](LICENSE)
[![tests](https://github.com/demonjd2026-afk/nikasha/actions/workflows/tests.yml/badge.svg)](https://github.com/demonjd2026-afk/nikasha/actions/workflows/tests.yml)
![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-f5b82e)
![Models: open](https://img.shields.io/badge/Models-open-0a7257)
![India AI Fest 2027](https://img.shields.io/badge/India_AI_Fest-2027-b81f4e)

**Is the AI you pay for the AI you get?**

![The landing page: a gold bar leaves a streak on a dark touchstone](docs/landing.png)

When you rent an AI model, the provider can quietly swap it for a cheaper one, compress it or add hidden instructions. The replies still look fine. Nikasha compares the replies you already receive with a trusted copy of the promised model, and adds up the evidence until it is strong enough to act on.

*Nikaṣa* (निकष) is Sanskrit for touchstone, the dark stone a goldsmith rubs gold on to see whether it is real.

Built for the India AI Fest 2027 Hackathon, Problem 2: *Verify what you pay for: an open monitor for AI inference services*.

## Try it

You need Python 3.11+ and Node 22+. No API keys, no GPU and no model downloads.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -e .
npm --prefix web ci && npm --prefix web run build
python -m nikasha serve
```

Open http://127.0.0.1:8000. On the **Live test** page you play the provider: swap the model while replies are coming in and see how long it takes to be caught. You can also let a sealed draw decide, make your guess, then open the seal.

![The live test catching a switch to an 8-bit copy](docs/live-test.png)

## How it works

![Architecture](docs/architecture.png)

1. **Seal.** The gateway passes your chat on and keeps a copy of the reply. A receipt goes into a signed log: salted fingerprints, scores, length and time, never the text.
2. **Compare.** A trusted copy of the promised model says how likely that exact reply was. So do copies of common cheats.
3. **Weigh.** Each reply moves one number, the odds that this is not the promised model. The alarm rings at 1,000 to 1.
4. **Explain.** After an alarm, a cause is named only if it fits the next replies. Otherwise the answer is "changed, cause unknown".

### Why one number, and why 1,000

The odds are an *e-process*. If the provider is honest, they are not expected to grow, and by Ville's inequality the chance that they **ever** reach 1,000 is at most 1 in 1,000, however often you look. A normal test loses its guarantee when you check it again and again. This one is made for it.

The guarantee has a condition: the trusted copy must really match what was promised (same weights, chat format and settings). Harmless number formats can be listed as allowed, and are then never treated as cheating.

The bet covers which cheat it is, what share of requests it affects, and when it started, so a swap in mid-stream is caught too.

## Results

Replayed from recorded scores of Qwen2.5-0.5B-Instruct on 48 questions in English, Hindi and Telugu. 300 runs for each cheat, 2,000 for each honest version, up to 1,500 replies in each run.

| What the provider did | Caught | Typical replies | Simple check |
|---|---|---|---|
| Older model | 100% | 1 | 100% |
| 4-bit compression | 100% | 1 | 100% |
| 4-bit on 1 request in 10 | 100% | 13 | 42% |
| 8-bit compression | 100% | 94 | 2.7% |
| 20% of weights removed (not in the bank) | 100% | 23 | 100% |
| Hidden instructions (wording not in the bank) | 100% | 3 | 100% |
| 6-bit compression (not in the bank) | 72% | 1,151 | 55% |
| **8-bit on 1 request in 10** | **0.3%** | missed | 1.7% |
| Swap to 4-bit after 500 honest replies | 100% | 2 | not run |
| Swap to 8-bit after 500 honest replies | 100% | 140 | not run |
| *Honest, wrongly flagged* | *0%* | | *2.4%* |

"Simple check" is a z-test on the average score, repeated after every reply. No extra questions were sent to the provider in any run. In these runs a wrong cause was never named: it was right or "unknown".

Run it yourself: `python -m nikasha.bench`

**With real models end to end:** a lab provider served SmolLM2-360M honestly for 60 replies, then switched to a 4-bit copy while still claiming the original. The gateway raised no alarm on the honest replies and caught the switch on the second reply after it. This was one run.

## Watch a real service

```bash
pip install -e ".[models]"
cp .env.example .env      # fill in the provider, a token and a signing key
set -a && source .env && set +a
python -m nikasha serve
```

Then change your app's base URL to `http://127.0.0.1:8000/v1` and use your gateway token as its API key. The promised model and the cheats to look for are listed in a *bank*, see [`banks/`](banks).

To test with a provider that cheats on request (downloads about 1 GB of models):

```bash
python -m nikasha.lab.provider --bank banks/smollm2-360m.json
NIKASHA_UPSTREAM=http://127.0.0.1:9000/v1 NIKASHA_TOKEN=lab NIKASHA_COSIGN=1 \
  NIKASHA_BANK=banks/smollm2-360m.json python -m nikasha serve
NIKASHA_TOKEN=lab python scripts/lab_traffic.py --honest 60 --then int4 --cheat 60
```

Use a separate terminal for each command. On a laptop without a GPU the last one takes several minutes.

## Check a verdict without trusting us

Save an evidence pack from the live test, then check it on the **Check a pack** page (in your browser, nothing is uploaded) or on the command line:

```bash
python -m nikasha verify nikasha-evidence-pack.json
```

It rebuilds the log, checks every signature and works the odds out again from the scores. The two checkers are separate programs, one in Python and one in TypeScript, tested against the same pack.

## Security and privacy

- Prompts and replies are never written to the log or the pack. Only salted SHA-256 fingerprints are.
- The provider's key stays on the server. The gateway will not start without its own token.
- The provider's address comes from the server's settings only, never from a request.
- Requests are limited in size and rate, sessions are capped, and the site runs under a strict content security policy.
- Models load from safetensors files only, at pinned revisions, with remote code off.

## Known limits

- It needs an open model. Without a trusted copy there is nothing to compare with.
- 8-bit compression on a small share of requests slips through.
- Only plain sampled chat is scored. Requests with temperature 0, top-p, tools or fixed formats are logged but not judged.
- Replies are split into tokens again from their text. If the split differs from the provider's, that reply's score is slightly off.
- A pack shows that receipts were not changed after signing. It can't prove who owns a key, and with only the buyer's signature it rests on the buyer's word about what was received.
- Speed checking runs in the recorded lab with simulated speeds, not on live traffic yet.
- The live log is kept in memory, so save the pack before you stop the server.
- The tests use a 0.5B model. Larger models are next, and the numbers may change.

## Development

```bash
pip install -e ".[dev]" && pytest && ruff check .
npm --prefix web test
npm --prefix web run dev     # with the server running on port 8000
```

| Folder | What is in it |
|---|---|
| `nikasha/` | Detector, log, gateway and server |
| `nikasha/lab/` | The provider that cheats on request |
| `web/` | Website and browser checker (React, TypeScript) |
| `banks/` | Promised models and suspects |
| `data/` | Recorded scores and published results |
| `scripts/` | Lab traffic and data exports |

## The website

The landing page is one live 3D scene (React Three Fiber) that follows your scroll. The numbers on it are worked out in the browser from recorded replies, not typed in. It has light and dark themes, works on phones, respects the reduced motion setting and falls back to a plain background where 3D is not available.

Built with three.js, React Three Fiber, Motion, Lenis and Phosphor icons (all MIT) and the Geist and Anek typefaces (OFL). The 3D models were made for this project. No third-party scripts, fonts or trackers are loaded at run time.

## Research behind it

- Ville (1939), and Ramdas, Grünwald, Vovk and Shafer, "Game-theoretic statistics and safe anytime-valid inference" (2023): evidence you can check at any time
- Wasserman, Ramdas and Balakrishnan, "Universal inference" (2020): testing against a set of allowed versions
- Shin, Ramdas and Rinaldo, "E-detectors" (2022): noticing a change at an unknown time
- Laurie, Langley and Kasper, "Certificate Transparency", RFC 6962 (2013): the log
- Zhang et al., "Real Money, Fake Models" (ACM CCS 2026): how common the problem is

## Licence

[Apache 2.0](LICENSE). The recorded questions come from the open Aya dataset. The models keep their own licences.

Jayanth Dolai: [LinkedIn](https://www.linkedin.com/in/jayanth-dolai-7b115213a/), [GitHub](https://github.com/demonjd2026-afk)
