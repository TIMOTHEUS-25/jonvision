import { createRoot } from 'react-dom/client'
import { OperatorApp } from './OperatorApp'
import { OutputApp } from './OutputApp'
import './styles.css'

// One bundle serves both windows: the output window loads with #output.
const isOutput = window.location.hash === '#output'
document.body.classList.add(isOutput ? 'is-output' : 'is-operator', `platform-${window.jv.platform}`)

createRoot(document.getElementById('root')!).render(isOutput ? <OutputApp /> : <OperatorApp />)
