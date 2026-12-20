import Link from 'next/link'

// Home page: one place to open every part of Beyond Words.
export default function Page() {
  return (
    <main className="min-h-dvh bg-[#101715] px-6 py-12 text-white">
      <div className="mx-auto flex max-w-3xl flex-col gap-8">
        <header>
          <p className="font-mono text-xs tracking-[0.2em] text-[#7fd6b5]">BEYOND WORDS</p>
          <h1 className="mt-2 text-4xl font-bold">Choose a screen</h1>
          <p className="mt-2 text-white/70">Everything runs on this device. No camera image ever leaves it.</p>
        </header>

        <Link href="/engine-test" className="rounded-xl border border-[#7fd6b5]/40 bg-white/5 p-6 transition hover:border-[#7fd6b5]">
          <p className="font-mono text-xs tracking-[0.2em] text-[#7fd6b5]">PART 1 · MAIN</p>
          <h2 className="mt-1 text-2xl font-bold">Eye engine test bench</h2>
          <p className="mt-1 text-white/70">Start the camera, calibrate, and tune Left / Right / Up / Blink.</p>
        </Link>

        <Link href="/patient" className="rounded-xl border border-[#7fd6b5]/40 bg-white/5 p-6 transition hover:border-[#7fd6b5]">
          <p className="font-mono text-xs tracking-[0.2em] text-[#7fd6b5]">PART 2 · USES PART 1</p>
          <h2 className="mt-1 text-2xl font-bold">Patient screen</h2>
          <p className="mt-1 text-white/70">The tiles the patient controls with their eyes. Hold the gear for 2 s for settings.</p>
        </Link>

        <Link href="/nurse" className="rounded-xl border border-[#7fd6b5]/40 bg-white/5 p-6 transition hover:border-[#7fd6b5]">
          <p className="font-mono text-xs tracking-[0.2em] text-[#7fd6b5]">PART 3 · NURSE PHONE</p>
          <h2 className="mt-1 text-2xl font-bold">Nurse screen</h2>
          <p className="mt-1 text-white/70">Receives patient requests over the ward Wi-Fi. Add ?dev=1 for the two-tab test.</p>
        </Link>
      </div>
    </main>
  )
}
