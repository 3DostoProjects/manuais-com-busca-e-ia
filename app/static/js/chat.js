// Manuais com Busca e IA | Dostoiewsky Carvalho | DostoLab Tecnologia LTDA | https://dostolab.com.br
// ── Chat IA ────────────────────────────────────────────────────────────────
(function () {
  const chatPanel  = document.getElementById('chat-panel');
  const messages   = document.getElementById('chat-messages');
  const input      = document.getElementById('chat-input');
  const btnToggle  = document.getElementById('btn-chat-toggle');
  const btnClose   = document.getElementById('btn-chat-close');
  const btnSend    = document.getElementById('btn-chat-send');
  const btnClear   = document.getElementById('btn-clear-chat');

  // Toggle panel
  btnToggle.addEventListener('click', () => chatPanel.classList.toggle('open'));
  btnClose.addEventListener('click',  () => chatPanel.classList.remove('open'));

  // Clear
  btnClear.addEventListener('click', () => {
    state.chatHistory = [];
    messages.innerHTML = `
      <div class="chat-msg ai">
        <div class="chat-bubble">Conversa reiniciada. Como posso ajudar? 🤖</div>
      </div>`;
  });

  // Auto-resize textarea
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  });

  // Send on Enter (Shift+Enter for newline)
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  btnSend.addEventListener('click', sendMessage);

  function addMessage(role, content, sources) {
    const div = document.createElement('div');
    div.className = `chat-msg ${role}`;

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';

    if (role === 'ai') {
      // Simple markdown-lite render for AI responses
      bubble.innerHTML = renderMini(content);
    } else {
      bubble.textContent = content;
    }
    div.appendChild(bubble);

    if (sources && sources.length > 0) {
      const srcDiv = document.createElement('div');
      srcDiv.className = 'chat-sources';
      srcDiv.append('📎 Fontes: ');
      sources.forEach(s => {
        const el = document.createElement('span');
        el.title = `Abrir ${s}`;
        el.textContent = s.split('/').pop();
        el.addEventListener('click', () => openFile(s));
        srcDiv.appendChild(el);
      });
      div.appendChild(srcDiv);
    }

    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
    return div;
  }

  function addThinking() {
    const div = document.createElement('div');
    div.className = 'chat-msg ai';
    div.innerHTML = `<div class="chat-thinking"><span></span><span></span><span></span></div>`;
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
    return div;
  }

  function renderMini(text) {
    // Minimal markdown: bold, code, links
    return text
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
      .replace(/`([^`]+)`/g, '<code style="background:var(--bg-base);padding:1px 5px;border-radius:4px;font-family:var(--mono);font-size:.85em;">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');
  }

  async function sendMessage() {
    const q = input.value.trim();
    if (!q) return;

    input.value = '';
    input.style.height = 'auto';
    btnSend.disabled = true;

    // Show user message
    addMessage('user', q);

    // O histórico vai sem a pergunta atual, que segue em campo próprio
    const history = state.chatHistory.slice(-6);
    state.chatHistory.push({ role: 'user', content: q });

    // Show thinking
    const thinkEl = addThinking();

    try {
      // Open chat panel if closed
      chatPanel.classList.add('open');

      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, history })
      });

      if (!resp.ok) throw new Error(await resp.text());
      const data = await resp.json();

      thinkEl.remove();
      addMessage('ai', data.answer, data.sources);

      // Update history
      state.chatHistory.push({ role: 'assistant', content: data.answer });

      // Keep history bounded
      if (state.chatHistory.length > 20) {
        state.chatHistory = state.chatHistory.slice(-20);
      }

    } catch (e) {
      thinkEl.remove();
      addMessage('ai', `❌ Erro: ${e.message}. Verifique se a OPENAI_API_KEY está configurada.`);
    } finally {
      btnSend.disabled = false;
      input.focus();
    }
  }

  // Suggest questions based on current file
  window.suggestChatQuestion = (filename) => {
    if (!filename) return;
    const name = filename.replace('.md', '').replace(/-/g, ' ');
    input.value = `Me explique o manual de ${name}`;
    chatPanel.classList.add('open');
    input.focus();
  };
})();
