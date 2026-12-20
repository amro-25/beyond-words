'use client'

type PairingScreenProps = {
  code: string
  error: string
  lockedSeconds: number
  devMode: boolean
  onCodeChange: (value: string) => void
  onConnect: () => void
}

export function PairingScreen({ code, error, lockedSeconds, devMode, onCodeChange, onConnect }: PairingScreenProps) {
  return (
    <main className="min-h-dvh overflow-y-auto bg-[var(--background)] px-5 py-8 text-[var(--foreground)] sm:px-8">
      <section className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-md flex-col justify-center gap-8">
        <header className="flex flex-col gap-3">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-[var(--signal)]">Beyond Words · Nurse</span>
          <h1 className="text-balance text-3xl font-bold leading-tight sm:text-4xl">Connect to patient tablet</h1>
          <p className="text-base leading-relaxed text-[var(--muted)]">Enter the pairing code shown on the patient tablet.</p>
        </header>

        <form onSubmit={(event) => { event.preventDefault(); onConnect() }} className="flex flex-col gap-5">
          <label htmlFor="pair-code" className="flex flex-col gap-3 text-sm font-semibold">
            6-digit pairing code
            <input
              id="pair-code"
              aria-describedby={error ? 'pair-error' : undefined}
              aria-invalid={Boolean(error)}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(event) => onCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
              className="min-h-20 w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-4 text-center font-mono text-4xl tracking-[0.35em] text-[var(--foreground)]"
              placeholder="······"
            />
          </label>
          {error && <p id="pair-error" className="text-sm font-semibold text-[#e1534b]" role="alert">{error}</p>}
          <button
            type="submit"
            disabled={code.length !== 6 || lockedSeconds > 0}
            className="min-h-16 w-full rounded-md bg-[var(--signal)] px-6 text-lg font-bold text-[var(--background)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {lockedSeconds > 0 ? `Try again in ${lockedSeconds}s` : 'Connect'}
          </button>
          {devMode && <p className="text-sm leading-relaxed text-[var(--muted)]">DEV ONLY · Code 000000 is for local two-tab testing only.</p>}
        </form>
      </section>
    </main>
  )
}
