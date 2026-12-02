import { createRoot } from 'react-dom/client'
import './styles.css'
import { Overlay } from './Overlay'
import { Chat } from './Chat'
import { Settings } from './Settings'

const [route, query = ''] = location.hash.replace(/^#/, '').split('?')
const params = new URLSearchParams(query)

function App() {
  if (route === '/overlay') return <Overlay />
  if (route === '/chat') return <Chat id={params.get('id') ?? ''} />
  return <Settings initialTab={params.get('tab') ?? 'providers'} />
}

if (route === '/overlay') document.body.style.background = '#000'
createRoot(document.getElementById('root')!).render(<App />)
