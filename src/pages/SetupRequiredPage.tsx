/** Mostrata quando mancano le variabili d'ambiente di Supabase (build non configurata). */
export function SetupRequiredPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
      <div className="max-w-lg rounded-2xl bg-white p-6 shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
        <h1 className="text-lg font-semibold text-zinc-900 dark:text-white">Configurazione mancante</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          L'app non è collegata a Supabase. Imposta le variabili <code className="font-mono text-xs">VITE_SUPABASE_URL</code> e{' '}
          <code className="font-mono text-xs">VITE_SUPABASE_PUBLISHABLE_KEY</code> (in <code className="font-mono text-xs">.env.local</code>{' '}
          per lo sviluppo, oppure nelle <em>Variables</em> del repository GitHub per il deploy) e ricompila l'app.
        </p>
        <p className="mt-3 text-sm text-zinc-500">Istruzioni complete in docs/SETUP.md.</p>
      </div>
    </div>
  );
}
