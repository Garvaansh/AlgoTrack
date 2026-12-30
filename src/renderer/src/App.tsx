import { useEffect, useRef } from 'react'
import { useAppStore } from '@/store/app'
import { AppShell } from '@/components/layout/AppShell'
import { ConnectivityScreen } from '@/components/layout/ConnectivityScreen'

function App(): React.JSX.Element {
  const initializedRef = useRef(false)
  const initialize = useAppStore((state) => state.initialize)
  const bootstrapping = useAppStore((state) => state.bootstrapping)
  const dbState = useAppStore((state) => state.dbStatus.state)

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    void initialize()
  }, [initialize])

  if (bootstrapping || dbState !== 'connected') {
    return <ConnectivityScreen />
  }

  return <AppShell />
}

export default App
