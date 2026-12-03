#!/usr/bin/env python3
"""Turns the tutorials' narration text into speech: python3 tools/voice.py [options]

Narration is plain text, one file a scene: tutorials/<set>/narration/<scene>.json, with "lines" (one
per narrated step). voice.json at the top of the repo names the voice and the model, and
"say": how to spell for the voice the words it would get wrong ("thingino" is written in the
text, "thin-jee-no" is what the voice is given).

Each line's audio is kept in tutorials/<set>/narration/audio/, named by a hash of what was said and
who said it, and committed. So a line is voiced once: this tool only calls the voice service
for lines whose text (or voice) has changed, and building the site needs neither it nor a key.

  --check    say what would be voiced and what it would cost; touch nothing (exit 1 if any)
  --drafts   include scenes marked "draft": true
  --prune    delete audio that no line uses any more

Voicing needs ffmpeg, and the key in $ELEVENLABS_API_KEY (or ~/.config/elevenlabs/api.env).
Before spending anything it asks the service what is left of the allowance and stops if the
job does not fit.

A scene with "track" also gets its lines joined into one file with the timings beside it
(tutorials/<set>/<out>.mp3 and .timing.json), for an animation that runs on its narration: each step
lasts as long as its line, and at least its "min_seconds"."""
import glob, hashlib, json, os, re, subprocess, sys, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(os.path.join(ROOT, "voice.json"), encoding="utf-8"))
LEAD, TAIL = 0.3, 0.7          # silence before and after a line within its step
API = "https://api.elevenlabs.io/v1"
args = set(sys.argv[1:])
unknown = args - {"--check", "--drafts", "--prune"}
if unknown:
    sys.exit(__doc__)

def spoken(text):
    """The text as the voice is given it: longer spellings first, whole words only."""
    for word in sorted(CFG["say"], key=len, reverse=True):
        text = re.sub(r"(?<![\w-])" + re.escape(word) + r"(?![\w-])", CFG["say"][word], text, flags=re.I)
    return text

def clip_path(folder, text):
    ident = json.dumps([CFG["provider"], CFG["model"], CFG["voice_id"], spoken(text)], ensure_ascii=False)
    return os.path.join(folder, "audio", hashlib.sha256(ident.encode()).hexdigest()[:16] + ".mp3")

def seconds(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True, check=True)
    return round(float(out.stdout), 2)

def key():
    k = os.environ.get("ELEVENLABS_API_KEY")
    env = os.path.expanduser("~/.config/elevenlabs/api.env")
    if not k and os.path.exists(env):
        m = re.search(r"^(?:export\s+)?(?:ELEVENLABS_API_KEY|XI_API_KEY)=['\"]?([^'\"\s]+)", open(env).read(), re.M)
        k = m and m.group(1)
    return k or sys.exit("voice: no ELEVENLABS_API_KEY")

def call(path, k, body=None):
    req = urllib.request.Request(API + path, data=body and json.dumps(body).encode(),
                                 headers={"xi-api-key": k, "Content-Type": "application/json", "User-Agent": "thingino-tutorials"})
    try:
        return urllib.request.urlopen(req, timeout=180).read()
    except urllib.error.HTTPError as e:
        sys.exit(f"voice: {path.split('?')[0]}: {e.code} {e.read()[:300].decode(errors='replace')}")

# ---------- what there is to say ----------
scenes, todo = [], []
for path in sorted(glob.glob(os.path.join(ROOT, "tutorials", "*", "narration", "*.json"))):
    if path.endswith(".audio.json"):       # this tool's own listing of a scene's clips
        continue
    scene = json.load(open(path, encoding="utf-8"))
    if scene.get("draft") and "--drafts" not in args:
        print(f"{os.path.relpath(path, ROOT)}: a draft, skipped")
        continue
    folder = os.path.dirname(path)
    clips = [clip_path(folder, line) for line in scene["lines"]]
    scenes.append((path, scene, folder, clips))
    todo += [(c, line) for c, line in zip(clips, scene["lines"]) if not os.path.exists(c)]

chars = sum(len(spoken(line)) for _, line in todo)
if "--check" in args:
    for c, line in todo:
        print(f"to voice ({len(spoken(line))} characters): {spoken(line)}")
    print(f"{len(todo)} line(s) to voice, {chars} characters" if todo else "every line has its audio")
    sys.exit(1 if todo else 0)

# ---------- voicing, within the allowance ----------
if todo:
    k = key()
    sub = json.loads(call("/user/subscription", k))
    left = sub["character_limit"] - sub["character_count"]
    rate = next((m.get("model_rates") or {}).get("character_cost_multiplier", 1) for m in json.loads(call("/models", k)) if m["model_id"] == CFG["model"])
    cost = round(chars * rate)
    print(f"{len(todo)} line(s), {chars} characters at x{rate} = about {cost} credits; {left} left")
    if cost > left:
        sys.exit("voice: that does not fit in what is left of the allowance; nothing was voiced")
    for c, line in todo:
        pcm = call(f"/text-to-speech/{CFG['voice_id']}?output_format=pcm_24000", k, {"text": spoken(line), "model_id": CFG["model"]})
        os.makedirs(os.path.dirname(c), exist_ok=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "-", "-b:a", "64k", c], input=pcm, check=True)
        print(f"voiced {os.path.relpath(c, ROOT)}: {seconds(c)} s")

# ---------- each scene's list of clips, and a joined track where one is asked for ----------
used = set()
for path, scene, folder, clips in scenes:
    used.update(clips)
    lengths = [seconds(c) for c in clips]
    listing = [{"file": "audio/" + os.path.basename(c), "seconds": s} for c, s in zip(clips, lengths)]
    with open(path[:-5] + ".audio.json", "w", encoding="utf-8") as f:
        json.dump(listing, f, indent=1)
        f.write("\n")
    track = scene.get("track")
    if not track:
        continue
    mins = track.get("min_seconds") or [0] * len(clips)
    assert len(mins) == len(clips), f"{path}: min_seconds needs one number a line"
    starts, at = [], 0.0
    for least, s in zip(mins, lengths):
        starts.append(at)
        at += max(least, s + LEAD + TAIL)
    out = os.path.join(os.path.dirname(folder), track["out"])
    delays = ";".join(f"[{i}:a]adelay={round((st + LEAD) * 1000)}:all=1[a{i}]" for i, st in enumerate(starts))
    mix = "".join(f"[a{i}]" for i in range(len(clips))) + f"amix=inputs={len(clips)}:normalize=0,apad[voice]"
    subprocess.run(["ffmpeg", "-y", "-v", "error", *[x for c in clips for x in ("-i", c)], "-filter_complex", delays + ";" + mix,
                    "-map", "[voice]", "-t", str(at), "-ac", "1", "-c:a", "libmp3lame", "-q:a", "5", out + ".mp3"], check=True)
    with open(out + ".timing.json", "w", encoding="utf-8") as f:
        json.dump({"clips": [{"seconds": s} for s in lengths]}, f)
    print(f"{os.path.relpath(out, ROOT)}.mp3: {at:.1f} s")

if "--prune" in args:
    for path in glob.glob(os.path.join(ROOT, "tutorials", "*", "narration", "audio", "*.mp3")):
        if path not in used:
            os.remove(path)
            print("removed", os.path.relpath(path, ROOT))
