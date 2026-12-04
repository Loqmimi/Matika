import './styles/base.css'
import './styles/app.css'

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) {
  throw new Error('Élément racine #app introuvable.')
}

app.innerHTML = `
  <main class="landing">
    <section class="intro-card" aria-labelledby="app-title">
      <p class="eyebrow">Une aventure pour réviser</p>
      <h1 id="app-title">Matika</h1>
      <p class="intro-copy">
        Les tables de multiplication bientôt dans l’arène.
      </p>
      <span class="status-badge">Projet en préparation</span>
    </section>
  </main>
`
