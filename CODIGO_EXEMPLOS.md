# 💻 Exemplos de Código - Liquid Glass UI

## 📋 Índice
1. [Glass Card Básico](#glass-card-básico)
2. [Botões Premium](#botões-premium)
3. [Progress Bar Shimmer](#progress-bar-shimmer)
4. [Status Badge](#status-badge)
5. [Background Animado](#background-animado)
6. [Partículas Flutuantes](#partículas-flutuantes)
7. [Toast Notifications](#toast-notifications)
8. [Stat Cards](#stat-cards)

---

## Glass Card Básico

### HTML
```html
<div class="glass-card">
  <h2 class="card-title">Título do Card</h2>
  <p class="card-description">Descrição do conteúdo</p>
  <button class="btn btn-primary">Ação</button>
</div>
```

### CSS
```css
.glass-card {
  background: rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(60px) saturate(180%);
  -webkit-backdrop-filter: blur(60px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 32px;
  padding: 40px;
  box-shadow: 
    0 8px 32px rgba(0, 0, 0, 0.35),
    0 2px 8px rgba(0, 0, 0, 0.2),
    inset 0 1px 0 rgba(255, 255, 255, 0.15),
    inset 0 -1px 0 rgba(0, 0, 0, 0.2);
  transition: all 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
  position: relative;
  overflow: hidden;
}

/* Shine Effect */
.glass-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.1),
    transparent
  );
  transition: left 0.7s ease;
  pointer-events: none;
}

.glass-card:hover::before {
  left: 100%;
}

/* Top Highlight */
.glass-card::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.4),
    transparent
  );
  opacity: 0.6;
}

.glass-card:hover {
  transform: translateY(-8px) scale(1.01);
  box-shadow: 
    0 16px 64px rgba(0, 0, 0, 0.45),
    0 4px 16px rgba(0, 122, 255, 0.2),
    inset 0 1px 0 rgba(255, 255, 255, 0.2),
    inset 0 -1px 0 rgba(0, 0, 0, 0.3);
  border-color: rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.1);
}
```

---

## Botões Premium

### HTML
```html
<!-- Botão Primary -->
<button class="btn btn-primary">
  <span>Iniciar Verificação</span>
</button>

<!-- Botão Secondary -->
<button class="btn btn-secondary">
  <span>Limpar</span>
</button>

<!-- Botão Danger -->
<button class="btn btn-danger">
  <span>Parar</span>
</button>
```

### CSS
```css
.btn {
  padding: 18px 36px;
  border: none;
  border-radius: 18px;
  font-size: 17px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  position: relative;
  overflow: hidden;
  font-family: 'Inter', sans-serif;
  letter-spacing: -0.01em;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
}

/* Ripple Effect */
.btn::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 0;
  height: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.25);
  transform: translate(-50%, -50%);
  transition: width 0.6s ease, height 0.6s ease;
}

.btn:active::before {
  width: 400px;
  height: 400px;
  transition: width 0s, height 0s;
}

/* Shimmer Effect */
.btn::after {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.2),
    transparent
  );
  transition: left 0.5s ease;
}

.btn:hover::after {
  left: 100%;
}

/* Primary Button */
.btn-primary {
  background: linear-gradient(135deg, #007AFF 0%, #5AC8FA 100%);
  color: white;
  box-shadow: 
    0 4px 20px rgba(0, 122, 255, 0.4),
    0 2px 8px rgba(0, 122, 255, 0.2),
    inset 0 1px 0 rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.btn-primary:hover {
  transform: translateY(-3px) scale(1.02);
  box-shadow: 
    0 8px 32px rgba(0, 122, 255, 0.5),
    0 4px 16px rgba(0, 122, 255, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
}

.btn-primary:active {
  transform: translateY(-1px) scale(0.98);
}

/* Secondary Button */
.btn-secondary {
  background: rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(40px);
  color: white;
  border: 1px solid rgba(255, 255, 255, 0.15);
  box-shadow: 
    0 4px 16px rgba(0, 0, 0, 0.2),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
}

.btn-secondary:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.25);
  transform: translateY(-2px);
  box-shadow: 
    0 8px 24px rgba(0, 0, 0, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.15);
}

/* Danger Button */
.btn-danger {
  background: linear-gradient(135deg, #FF3B30 0%, #FF2D55 100%);
  color: white;
  box-shadow: 
    0 4px 20px rgba(255, 59, 48, 0.4),
    0 2px 8px rgba(255, 59, 48, 0.2),
    inset 0 1px 0 rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.btn-danger:hover {
  transform: translateY(-3px) scale(1.02);
  box-shadow: 
    0 8px 32px rgba(255, 59, 48, 0.5),
    0 4px 16px rgba(255, 59, 48, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
}
```

---

## Progress Bar Shimmer

### HTML
```html
<div class="progress-bar-container">
  <div class="progress-bar" id="progressBar" style="width: 0%"></div>
</div>
```

### CSS
```css
.progress-bar-container {
  background: rgba(255, 255, 255, 0.04);
  backdrop-filter: blur(20px);
  border-radius: 100px;
  height: 14px;
  overflow: hidden;
  position: relative;
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.2);
}

.progress-bar {
  height: 100%;
  background: linear-gradient(
    90deg,
    #007AFF 0%,
    #5AC8FA 25%,
    #AF52DE 50%,
    #FF2D55 75%,
    #007AFF 100%
  );
  background-size: 300% 100%;
  border-radius: 100px;
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1);
  animation: shimmerFlow 3s linear infinite;
  position: relative;
  box-shadow: 
    0 0 20px rgba(0, 122, 255, 0.5),
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
}

.progress-bar::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.4),
    transparent
  );
  animation: slideShimmer 2s ease-in-out infinite;
}

@keyframes shimmerFlow {
  0% { background-position: 0% 0%; }
  100% { background-position: 300% 0%; }
}

@keyframes slideShimmer {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(200%); }
}
```

### JavaScript
```javascript
// Atualizar progresso
function updateProgress(percentage) {
  const progressBar = document.getElementById('progressBar');
  progressBar.style.width = percentage + '%';
}

// Exemplo de uso
updateProgress(75); // 75%
```

---

## Status Badge

### HTML
```html
<div class="status-badge status-ready">
  <span class="status-dot"></span>
  <span id="statusText">WhatsApp Conectado ✓</span>
</div>
```

### CSS
```css
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 14px 28px;
  background: rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(40px);
  -webkit-backdrop-filter: blur(40px);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 100px;
  font-size: 15px;
  font-weight: 700;
  box-shadow: 
    0 4px 16px rgba(0, 0, 0, 0.2),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
  transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  position: relative;
  overflow: hidden;
}

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  animation: pulse 2.5s ease-in-out infinite;
  box-shadow: 0 0 12px currentColor;
  position: relative;
}

.status-dot::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 2px solid currentColor;
  opacity: 0;
  animation: ripple 2.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.7; transform: scale(1.3); }
}

@keyframes ripple {
  0% { transform: scale(0.8); opacity: 1; }
  100% { transform: scale(2); opacity: 0; }
}

/* Status Colors */
.status-waiting .status-dot { color: #FF9500; }
.status-ready .status-dot { color: #34C759; }
.status-running .status-dot { color: #007AFF; }
```

---

## Background Animado

### HTML
```html
<body>
  <!-- Background é aplicado via CSS -->
</body>
```

### CSS
```css
body {
  background: #0a0e1a;
  position: relative;
}

/* Mesh Gradient Animado */
body::before {
  content: '';
  position: fixed;
  top: -50%;
  left: -50%;
  width: 200%;
  height: 200%;
  background: 
    radial-gradient(circle at 20% 30%, rgba(0, 122, 255, 0.25) 0%, transparent 40%),
    radial-gradient(circle at 80% 70%, rgba(175, 82, 222, 0.2) 0%, transparent 40%),
    radial-gradient(circle at 40% 80%, rgba(90, 200, 250, 0.18) 0%, transparent 40%),
    radial-gradient(circle at 60% 20%, rgba(255, 45, 85, 0.15) 0%, transparent 40%),
    radial-gradient(circle at 90% 40%, rgba(88, 86, 214, 0.2) 0%, transparent 40%);
  animation: meshFloat 25s ease-in-out infinite;
  z-index: 0;
  opacity: 0.8;
}

/* Overlay Gradiente */
body::after {
  content: '';
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: 
    linear-gradient(135deg, rgba(10, 14, 26, 0.95) 0%, rgba(15, 22, 41, 0.9) 50%, rgba(10, 14, 26, 0.95) 100%);
  z-index: 0;
  pointer-events: none;
}

@keyframes meshFloat {
  0%, 100% { 
    transform: translate(0, 0) rotate(0deg) scale(1); 
    opacity: 0.8;
  }
  25% { 
    transform: translate(5%, -8%) rotate(2deg) scale(1.05); 
    opacity: 0.9;
  }
  50% { 
    transform: translate(-3%, 5%) rotate(-1deg) scale(0.98); 
    opacity: 0.85;
  }
  75% { 
    transform: translate(8%, 3%) rotate(1.5deg) scale(1.02); 
    opacity: 0.9;
  }
}
```

---

## Partículas Flutuantes

### HTML
```html
<div class="particles" id="particles"></div>
```

### CSS
```css
.particles {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
  pointer-events: none;
  overflow: hidden;
}

.particle {
  position: absolute;
  width: 4px;
  height: 4px;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.8), transparent);
  border-radius: 50%;
  animation: float linear infinite;
  opacity: 0;
}

@keyframes float {
  0% {
    transform: translateY(100vh) translateX(0) scale(0);
    opacity: 0;
  }
  10% {
    opacity: 1;
  }
  90% {
    opacity: 1;
  }
  100% {
    transform: translateY(-100vh) translateX(100px) scale(1);
    opacity: 0;
  }
}
```

### JavaScript
```javascript
function createParticles() {
  const particlesContainer = document.getElementById('particles');
  const particleCount = 30;

  for (let i = 0; i < particleCount; i++) {
    const particle = document.createElement('div');
    particle.className = 'particle';
    particle.style.left = Math.random() * 100 + '%';
    particle.style.animationDuration = (Math.random() * 15 + 10) + 's';
    particle.style.animationDelay = Math.random() * 5 + 's';
    particle.style.width = particle.style.height = (Math.random() * 4 + 2) + 'px';
    particlesContainer.appendChild(particle);
  }
}

// Chamar ao carregar a página
createParticles();
```

---

## Toast Notifications

### HTML
```html
<!-- Toast é criado dinamicamente via JavaScript -->
```

### CSS
```css
.toast {
  position: fixed;
  top: 32px;
  right: 32px;
  background: rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(80px) saturate(180%);
  -webkit-backdrop-filter: blur(80px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 20px;
  padding: 20px 28px;
  box-shadow: 
    0 12px 48px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.15);
  z-index: 1000;
  animation: slideInRight 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
  max-width: 420px;
  font-weight: 600;
  font-size: 15px;
}

@keyframes slideInRight {
  from {
    opacity: 0;
    transform: translateX(120px) scale(0.9);
  }
  to {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
}

.toast.success { 
  border-left: 4px solid #34C759;
  box-shadow: 
    0 12px 48px rgba(52, 199, 89, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.15);
}

.toast.error { 
  border-left: 4px solid #FF3B30;
  box-shadow: 
    0 12px 48px rgba(255, 59, 48, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.15);
}

.toast.info { 
  border-left: 4px solid #007AFF;
  box-shadow: 
    0 12px 48px rgba(0, 122, 255, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.15);
}
```

### JavaScript
```javascript
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  
  // Auto-dismiss após 4 segundos
  setTimeout(() => {
    toast.style.animation = 'slideInRight 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) reverse';
    setTimeout(() => toast.remove(), 400);
  }, 4000);
}

// Exemplos de uso
showToast('Operação realizada com sucesso!', 'success');
showToast('Erro ao processar requisição.', 'error');
showToast('Informação importante.', 'info');
```

---

## Stat Cards

### HTML
```html
<div class="progress-stats">
  <div class="stat-card">
    <div class="stat-label">Processados</div>
    <div class="stat-value" id="processedCount">0</div>
  </div>
  <div class="stat-card">
    <div class="stat-label">Com Foto</div>
    <div class="stat-value" id="withPhotoCount">0</div>
  </div>
  <div class="stat-card">
    <div class="stat-label">Sem Foto</div>
    <div class="stat-value" id="withoutPhotoCount">0</div>
  </div>
  <div class="stat-card">
    <div class="stat-label">Total</div>
    <div class="stat-value" id="totalCount">0</div>
  </div>
</div>
```

### CSS
```css
.progress-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 20px;
}

.stat-card {
  background: rgba(255, 255, 255, 0.04);
  backdrop-filter: blur(20px);
  padding: 24px;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  box-shadow: 
    0 4px 16px rgba(0, 0, 0, 0.15),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
  position: relative;
  overflow: hidden;
}

.stat-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(90deg, #007AFF, #AF52DE);
  opacity: 0;
  transition: opacity 0.4s ease;
}

.stat-card:hover {
  background: rgba(255, 255, 255, 0.08);
  transform: translateY(-4px) scale(1.02);
  box-shadow: 
    0 8px 32px rgba(0, 0, 0, 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
}

.stat-card:hover::before {
  opacity: 1;
}

.stat-label {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  margin-bottom: 10px;
  font-weight: 700;
}

.stat-value {
  font-size: 40px;
  font-weight: 900;
  background: linear-gradient(135deg, #5AC8FA, #007AFF, #AF52DE);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  letter-spacing: -0.02em;
  line-height: 1;
}
```

---

## 🎨 CSS Variables

### Definição
```css
:root {
  /* Cores Principais */
  --primary: #007AFF;
  --primary-light: #5AC8FA;
  --primary-dark: #0051D5;
  --success: #34C759;
  --warning: #FF9500;
  --danger: #FF3B30;
  --purple: #AF52DE;
  --pink: #FF2D55;
  --cyan: #5AC8FA;
  --indigo: #5856D6;
  
  /* Texto */
  --text-primary: rgba(255, 255, 255, 0.98);
  --text-secondary: rgba(255, 255, 255, 0.7);
  --text-tertiary: rgba(255, 255, 255, 0.5);
  
  /* Glass */
  --glass-bg: rgba(255, 255, 255, 0.06);
  --glass-bg-hover: rgba(255, 255, 255, 0.1);
  --glass-border: rgba(255, 255, 255, 0.15);
  --glass-border-hover: rgba(255, 255, 255, 0.25);
  --glass-shadow: rgba(0, 0, 0, 0.4);
  --glass-highlight: rgba(255, 255, 255, 0.15);
  
  /* Blur */
  --blur-sm: 20px;
  --blur-md: 40px;
  --blur-lg: 60px;
  --blur-xl: 80px;
  
  /* Easing */
  --spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --smooth: cubic-bezier(0.4, 0, 0.2, 1);
  --bounce: cubic-bezier(0.68, -0.55, 0.265, 1.55);
}
```

### Uso
```css
.elemento {
  background: var(--glass-bg);
  backdrop-filter: blur(var(--blur-lg));
  border: 1px solid var(--glass-border);
  color: var(--text-primary);
  transition: all 0.4s var(--spring);
}
```

---

## 📱 Responsividade

### Media Query
```css
@media (max-width: 768px) {
  .glass-card {
    padding: 28px;
    border-radius: 24px;
  }

  .btn {
    width: 100%;
  }

  .progress-stats {
    grid-template-columns: 1fr;
  }

  .toast {
    top: 20px;
    right: 20px;
    left: 20px;
    max-width: none;
  }
}
```

---

## 🚀 Performance Tips

### GPU Acceleration
```css
.elemento {
  transform: translateZ(0);
  will-change: transform;
}
```

### Otimização de Animações
```css
/* Use transform e opacity para animações suaves */
.elemento {
  transition: transform 0.3s, opacity 0.3s;
}

/* Evite animar propriedades pesadas */
/* ❌ Evite: width, height, top, left */
/* ✅ Use: transform, opacity */
```

---

**Desenvolvido com 💙 usando Liquid Glass Design System**
