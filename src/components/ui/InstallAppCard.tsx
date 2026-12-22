import { useState } from 'react'
import { Smartphone } from 'lucide-react'
import { useInstall } from '../../lib/pwa'

/** "Get the app" card for the parent and admin apps (each installs separately, with its own icon). */
export function InstallAppCard({ title, text, className = 'mt-6' }: { title: string; text: string; className?: string }) {
  const ins = useInstall()
  const [steps, setSteps] = useState(false)
  if (ins.installed || (!ins.canPrompt && !ins.iosSteps)) return null
  return (
    <div className={`rounded-2xl border border-lime/30 bg-lime/5 p-5 text-sm ${className}`} data-testid="install-app">
      <p className="flex items-center gap-2 font-semibold text-white"><Smartphone size={18} className="text-lime" /> {title}</p>
      <p className="mt-1 text-mist">{text}</p>
      {ins.canPrompt && <button type="button" className="btn-primary mt-3 !py-2" onClick={() => void ins.prompt()}>Install app</button>}
      {ins.iosSteps && (steps
        ? <ol className="mt-3 list-decimal space-y-1 pl-5 text-white/80"><li>Tap the Share button in Safari.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>
        : <button type="button" className="btn-primary mt-3 !py-2" onClick={() => setSteps(true)}>Show me how (iPhone)</button>)}
    </div>
  )
}
