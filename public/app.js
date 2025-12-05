// WhatsApp Photo Bot - Enhanced Frontend Application

class WhatsAppBotApp {
  constructor() {
    this.state = {
      results: [],
      totalPlanned: 0,
      currentDone: 0,
      currentPercent: 0,
      plannedFromServer: 0,
      numbersFromFile: '',
      isRunning: false
    };
    
    this.elements = {};
    this.eventSource = null;
    
    this.init();
  }
  
  init() {
    this.cacheElements();
    this.attachEventListeners();
    this.setupSSE();
    this.createParticles();
  }
  
  cacheElements() {
    this.elements = {
      // Form elements
      numbersInput: document.getElementById('numbers'),
      fileInput: document.getElementById('file'),
      delayInput: document.getElementById('delay'),
      timeoutInput: document.getElementById('timeout'),
      downloadPhotosCheckbox: document.getElementById('downloadPhotos'),
      onlyActiveCheckbox: document.getElementById('onlyActive'),
      onlyPhotoCheckbox: document.getElementById('onlyPhoto'),
      
      // Buttons
      startBtn: document.getElementById('startBtn'),
      stopBtn: document.getElementById('stopBtn'),
      
      // Display elements
      statusBadge: document.getElementById('status'),
      counterBadge: document.getElementById('counter'),
      progressPill: document.getElementById('progressPill'),
      progressFill: document.getElementById('progressFill'),
      progressText: document.getElementById('progressText'),
      qrCanvas: document.getElementById('qrCanvas'),
      logsContainer: document.getElementById('logs'),
      resultsTable: document.getElementById('results')
    };
  }
  
  attachEventListeners() {
    // File upload
    this.elements.fileInput.addEventListener('change', (e) => this.handleFileUpload(e));
    
    // Filter checkboxes
    this.elements.onlyActiveCheckbox.addEventListener('change', () => this.renderResults());
    this.elements.onlyPhotoCheckbox.addEventListener('change', () => this.renderResults());
    
    // Buttons
    this.elements.startBtn.addEventListener('click', () => this.handleStart());
    this.elements.stopBtn.addEventListener('click', () => this.handleStop());
  }
  
  createParticles() {
    const particlesContainer = document.createElement('div');
    particlesContainer.className = 'particles';
    document.body.appendChild(particlesContainer);
    
    for (let i = 0; i < 30; i++) {
      const particle = document.createElement('div');
      particle.className = 'particle';
      particle.style.left = `${Math.random() * 100}%`;
      particle.style.animationDelay = `${Math.random() * 20}s`;
      particle.style.animationDuration = `${15 + Math.random() * 10}s`;
      particlesContainer.appendChild(particle);
    }
  }
  
  // File handling
  handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (e) => {
      this.state.numbersFromFile = e.target.result || '';
      const pairs = this.parsePairs(this.state.numbersFromFile);
      this.addLog(`📁 Arquivo carregado com ${pairs.length} linhas (numero,CPF)`);
      this.showToast(`Arquivo carregado: ${pairs.length} números`, 'success');
    };
    reader.readAsText(file);
  }
  
  // Parsing utilities
  parsePairs(raw) {
    if (!raw) return [];
    return raw
      .split(/(?:\r?\n|;)+/)
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => {
        const [numero, ...rest] = line.split(',');
        const cpf = (rest.join(',') || '').trim();
        return { numero: (numero || '').trim(), cpf };
      })
      .filter(p => p.numero);
  }
  
  // Status management
  setStatus(text, className) {
    this.elements.statusBadge.textContent = text;
    this.elements.statusBadge.className = `badge ${className}`;
  }
  
  setProgress(done = 0, total = 0) {
    this.state.currentDone = Math.max(0, done || 0);
    this.state.currentPercent = total > 0 ? (this.state.currentDone / total) * 100 : 0;
    
    this.elements.progressFill.style.width = `${this.state.currentPercent}%`;
    this.elements.progressText.innerHTML = `
      <span>${this.state.currentDone}/${total}</span>
      <span>${Math.round(this.state.currentPercent)}%</span>
    `;
  }
  
  // Logging
  addLog(message) {
    const time = new Date().toLocaleTimeString('pt-BR');
    const logEntry = document.createElement('div');
    logEntry.className = 'log-entry';
    logEntry.textContent = `[${time}] ${message}`;
    
    this.elements.logsContainer.insertBefore(logEntry, this.elements.logsContainer.firstChild);
    
    // Keep only last 50 logs
    while (this.elements.logsContainer.children.length > 50) {
      this.elements.logsContainer.removeChild(this.elements.logsContainer.lastChild);
    }
  }
  
  // Toast notifications
  showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = 'toast';
    
    const icon = {
      success: '✓',
      error: '✕',
      warning: '⚠',
      info: 'ℹ'
    }[type] || 'ℹ';
    
    toast.innerHTML = `
      <div style="display: flex; align-items: center; gap: 12px;">
        <span style="font-size: 1.5rem;">${icon}</span>
        <span>${message}</span>
      </div>
    `;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'slideInUp 0.4s ease reverse';
      setTimeout(() => toast.remove(), 400);
    }, 3000);
  }
  
  // Results rendering
  renderResults() {
    const filtered = this.state.results
      .filter(r => this.elements.onlyActiveCheckbox.checked ? r.existe : true)
      .filter(r => this.elements.onlyPhotoCheckbox.checked ? !!r.fotoUrl : true);
    
    this.elements.resultsTable.innerHTML = filtered.map((r, idx) => {
      const statusClass = r.erro === 'timeout' ? 'timeout' : r.existe ? 'ok' : 'fail';
      const statusText = r.erro ? r.erro : r.existe ? '✓ existe' : '✕ não encontrado';
      const foto = r.fotoUrl 
        ? `<img class="preview-img" src="${r.fotoUrl}" alt="foto" loading="lazy">` 
        : '<span style="color: var(--text-muted);">—</span>';
      const chat = r.chatLink 
        ? `<a href="${r.chatLink}" target="_blank" rel="noopener">Abrir</a>` 
        : '<span style="color: var(--text-muted);">—</span>';
      
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${r.numero || '—'}</td>
          <td>${r.cpf || '—'}</td>
          <td>${r.nome || '—'}</td>
          <td>${r.mae || '—'}</td>
          <td><span class="pill ${statusClass}">${statusText}</span></td>
          <td>${r.duracaoMs ? `${r.duracaoMs}ms` : '—'}</td>
          <td>${foto}</td>
          <td>${chat}</td>
        </tr>
      `;
    }).join('');
    
    // Update counter
    let filterTag = '';
    if (this.elements.onlyActiveCheckbox.checked || this.elements.onlyPhotoCheckbox.checked) {
      const tags = [];
      if (this.elements.onlyActiveCheckbox.checked) tags.push('ativos');
      if (this.elements.onlyPhotoCheckbox.checked) tags.push('com foto');
      filterTag = ` (${tags.join(' + ')})`;
    }
    
    this.elements.counterBadge.textContent = `${filtered.length} resultados${filterTag}`;
  }
  
  // API handlers
  async handleStart() {
    const pairsInput = this.parsePairs(this.elements.numbersInput.value);
    const pairsFile = this.parsePairs(this.state.numbersFromFile);
    const pairs = [...pairsInput, ...pairsFile].filter(p => p.numero);
    
    if (!pairs.length) {
      this.addLog('⚠ Nenhum número informado');
      this.showToast('Por favor, insira números para processar', 'warning');
      return;
    }
    
    const numbersList = pairs.map(p => p.numero);
    const cpfsList = pairs.map(p => p.cpf || '');
    
    // Reset state
    this.state.results = [];
    this.state.totalPlanned = numbersList.length;
    this.state.plannedFromServer = 0;
    this.renderResults();
    
    // Update UI
    this.elements.startBtn.disabled = true;
    this.elements.stopBtn.disabled = false;
    this.state.isRunning = true;
    
    this.addLog(`🚀 Iniciando varredura para ${numbersList.length} números...`);
    this.elements.progressPill.textContent = `0/${this.state.totalPlanned}`;
    this.setProgress(0, this.state.totalPlanned);
    
    try {
      const response = await fetch('/api/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numeros: numbersList.join('\n'),
          cpfs: cpfsList.join('\n'),
          delayMs: Number(this.elements.delayInput.value || 0),
          timeoutMs: Number(this.elements.timeoutInput.value || 8000),
          downloadPhotos: this.elements.downloadPhotosCheckbox.checked
        })
      });
      
      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Erro desconhecido' }));
        this.addLog(`❌ ${error.message}`);
        this.showToast(error.message, 'error');
        this.elements.startBtn.disabled = false;
        this.elements.stopBtn.disabled = true;
        this.state.isRunning = false;
      } else {
        const data = await response.json();
        this.state.plannedFromServer = Number(data.total || 0) || this.state.totalPlanned;
        this.state.totalPlanned = this.state.plannedFromServer;
        this.elements.progressPill.textContent = `0/${this.state.totalPlanned}`;
        this.setProgress(0, this.state.totalPlanned);
        this.addLog(`✓ Processo iniciado. Total: ${this.state.totalPlanned}`);
        this.showToast('Varredura iniciada com sucesso!', 'success');
      }
    } catch (error) {
      this.addLog(`❌ ${error.message}`);
      this.showToast('Erro ao iniciar varredura', 'error');
      this.elements.startBtn.disabled = false;
      this.elements.stopBtn.disabled = true;
      this.state.isRunning = false;
    }
  }
  
  async handleStop() {
    this.elements.stopBtn.disabled = true;
    this.addLog('⏸ Solicitando parada...');
    
    try {
      const response = await fetch('/api/stop', { method: 'POST' });
      
      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Erro ao parar' }));
        this.addLog(`❌ ${error.message}`);
        this.showToast(error.message, 'error');
      } else {
        this.addLog('✓ Parada solicitada. Aguardando finalizar número atual...');
        this.showToast('Parando processo...', 'info');
      }
    } catch (error) {
      this.addLog(`❌ ${error.message}`);
      this.showToast('Erro ao solicitar parada', 'error');
    }
  }
  
  // SSE Event handlers
  setupSSE() {
    this.eventSource = new EventSource('/api/events');
    
    this.eventSource.addEventListener('qr', (e) => {
      const data = JSON.parse(e.data);
      this.setStatus('Escaneie o QR', 'waiting');
      this.addLog('📱 QR Code gerado. Escaneie com seu WhatsApp');
      
      // Generate QR code
      const qr = new QRious({
        element: this.elements.qrCanvas,
        value: data.qr,
        size: 240,
        level: 'H'
      });
      
      this.elements.qrCanvas.setAttribute('data-qr', 'true');
    });
    
    this.eventSource.addEventListener('status', (e) => {
      const data = JSON.parse(e.data);
      
      switch (data.status) {
        case 'ready':
          this.setStatus('Conectado', 'ready');
          this.elements.startBtn.disabled = false;
          this.elements.stopBtn.disabled = true;
          this.state.isRunning = false;
          if (!this.elements.qrCanvas.getAttribute('data-qr')) {
            this.addLog('✓ WhatsApp conectado e pronto!');
            this.showToast('WhatsApp conectado!', 'success');
          }
          break;
        case 'running':
          this.setStatus('Consultando...', 'running');
          this.state.isRunning = true;
          break;
        case 'waiting_qr':
          this.setStatus('Aguardando QR', 'waiting');
          break;
        case 'stopping':
          this.setStatus('Parando...', 'waiting');
          break;
      }
    });
    
    this.eventSource.addEventListener('progress', (e) => {
      const data = JSON.parse(e.data);
      const total = this.state.totalPlanned || data.total || this.state.plannedFromServer || 0;
      const done = Math.min(data.index + 1, total);
      
      this.elements.progressPill.textContent = `${done}/${total}`;
      this.setProgress(done, total);
      
      if (data.numero) {
        this.addLog(`🔍 Consultando ${data.numero} (${done}/${total})`);
      }
    });
    
    this.eventSource.addEventListener('result', (e) => {
      const data = JSON.parse(e.data);
      this.state.results[data.index] = data.result;
      this.renderResults();
    });
    
    this.eventSource.addEventListener('done', (e) => {
      const data = JSON.parse(e.data);
      this.addLog(`✓ Concluído: ${data.ok}/${data.total} encontrados`);
      this.showToast(`Varredura concluída! ${data.ok} números encontrados`, 'success');
      
      this.elements.startBtn.disabled = false;
      this.elements.stopBtn.disabled = true;
      this.state.isRunning = false;
      
      this.state.plannedFromServer = data.total || this.state.plannedFromServer || this.state.totalPlanned;
      this.setProgress(data.total, this.state.plannedFromServer);
    });
    
    this.eventSource.addEventListener('stopped', (e) => {
      const data = JSON.parse(e.data);
      this.addLog(`⏸ Processo parado. Processados ${data.processed}/${data.planned}`);
      this.showToast(`Processo parado: ${data.processed} números processados`, 'info');
      
      this.elements.startBtn.disabled = false;
      this.elements.stopBtn.disabled = true;
      this.state.isRunning = false;
      
      this.setProgress(data.processed, data.planned);
    });
    
    this.eventSource.addEventListener('error', (e) => {
      if (e.data) {
        try {
          const data = JSON.parse(e.data);
          this.addLog(`❌ ${data.message}`);
          this.showToast(data.message, 'error');
        } catch {
          this.addLog('❌ Erro durante o processamento');
        }
      }
      
      this.elements.startBtn.disabled = false;
      this.elements.stopBtn.disabled = true;
      this.state.isRunning = false;
      this.setProgress(0, this.state.totalPlanned || 0);
    });
  }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  window.app = new WhatsAppBotApp();
});
