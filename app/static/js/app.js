// Manuais com Busca e IA | Dostoiewsky Carvalho | DostoLab Tecnologia LTDA | https://dostolab.com.br
// ── State ──────────────────────────────────────────────────────────────────
const state = {
  currentFile: null,
  editing: false,
  monacoEditor: null,
  monacoLoaded: false,
  chatHistory: [],
};

// ── Toast ──────────────────────────────────────────────────────────────────
function toast(msg, type = 'info', duration = 3000) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `show ${type}`;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = ''; }, duration);
}

// ── API ────────────────────────────────────────────────────────────────────
async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const r = await fetch(path, opts);
  if (!r.ok) { const t = await r.text(); throw new Error(t); }
  return r.json();
}

// ── Status ─────────────────────────────────────────────────────────────────
async function checkStatus() {
  try {
    const s = await api('GET', '/api/status');
    const dot = document.getElementById('status-dot');
    const txt = document.getElementById('status-text');
    const banner = document.getElementById('index-banner');
    document.getElementById('chat-model').textContent = s.model;
    state.gitea = s.gitea;
    if (!s.ai) {
      dot.className = 'status-dot warn';
      txt.textContent = `${s.files} manuais · IA sem chave`;
      banner.classList.add('hidden');
      return;
    }
    if (s.indexed) {
      dot.className = 'status-dot';
      txt.textContent = `IA pronta · ${s.files} manuais`;
      banner.classList.add('hidden');
    } else {
      dot.className = 'status-dot warn';
      txt.textContent = `${s.files} manuais · IA não indexada`;
      banner.classList.remove('hidden');
    }
  } catch (e) {
    document.getElementById('status-text').textContent = 'Erro de conexão';
  }
}

// ── File Tree ──────────────────────────────────────────────────────────────
async function loadTree() {
  const container = document.getElementById('file-tree');
  try {
    const root = await api('GET', '/api/tree');
    container.innerHTML = '';
    renderTree(root.children || [], container, '');
    loadQuickLinks(root.children || []);
  } catch (e) {
    container.innerHTML = '<div style="padding:12px;color:var(--red);font-size:12px;">Erro ao carregar arquivos</div>';
  }
}

function renderTree(nodes, container, prefix) {
  nodes.forEach(node => {
    const div = document.createElement('div');
    if (node.type === 'dir') {
      div.className = 'tree-item tree-dir';
      div.innerHTML = `<span class="tree-ico">📁</span><span class="tree-name">${escapeHtml(node.name)}</span><span class="tree-chevron">▶</span>`;
      const children = document.createElement('div');
      children.className = 'tree-children collapsed';
      if (node.children) renderTree(node.children, children, node.path);
      div.addEventListener('click', () => {
        const ch = div.querySelector('.tree-chevron');
        children.classList.toggle('collapsed');
        ch.classList.toggle('open');
      });
      container.appendChild(div);
      container.appendChild(children);
    } else if (node.name.endsWith('.md')) {
      div.className = 'tree-item';
      div.dataset.path = node.path;
      div.innerHTML = `<span class="tree-ico">📄</span><span class="tree-name">${escapeHtml(node.name.replace('.md', ''))}</span>`;
      div.addEventListener('click', () => openFile(node.path));
      container.appendChild(div);
    }
  });
}

function loadQuickLinks(nodes) {
  const ql = document.getElementById('quick-links');
  ql.innerHTML = '';
  nodes.filter(n => n.type === 'file' && n.name.endsWith('.md')).slice(0, 6).forEach(n => {
    const b = document.createElement('div');
    b.className = 'quick-link';
    b.textContent = '📄 ' + n.name.replace('.md', '');
    b.addEventListener('click', () => openFile(n.path));
    ql.appendChild(b);
  });
}

// ── Open File ──────────────────────────────────────────────────────────────
async function openFile(path) {
  if (state.editing) cancelEdit();
  state.currentFile = path;

  // Highlight active tree item
  document.querySelectorAll('.tree-item').forEach(el => el.classList.remove('active'));
  const active = document.querySelector(`.tree-item[data-path="${CSS.escape(path)}"]`);
  if (active) {
    active.classList.add('active');
    // Open parent dirs
    let parent = active.parentElement;
    while (parent && parent.id !== 'file-tree') {
      if (parent.classList.contains('tree-children')) {
        parent.classList.remove('collapsed');
        const prev = parent.previousElementSibling;
        if (prev) { prev.querySelector('.tree-chevron')?.classList.add('open'); }
      }
      parent = parent.parentElement;
    }
  }

  // Update toolbar
  const parts = path.split('/');
  document.getElementById('toolbar-path').innerHTML =
    parts.map((p, i) => i === parts.length - 1 ? `<span>${escapeHtml(p)}</span>` : escapeHtml(p)).join(' / ');
  document.getElementById('toolbar-actions').style.display = 'flex';
  document.getElementById('btn-commit').style.display = state.gitea ? '' : 'none';

  // Load content
  try {
    const data = await api('GET', `/api/file?path=${encodeURIComponent(path)}`);
    state.fileContent = data.content;
    showViewer(data.content);
    showView('viewer');
  } catch (e) {
    toast('Erro ao abrir arquivo: ' + e.message, 'error');
  }
}

function showViewer(md) {
  const viewer = document.getElementById('viewer');
  marked.setOptions({ breaks: true, gfm: true });
  viewer.innerHTML = DOMPurify.sanitize(marked.parse(md));
  // Syntax highlight
  viewer.querySelectorAll('pre code').forEach(block => {
    hljs.highlightElement(block);
  });
}

function showView(view) {
  document.getElementById('welcome').style.display = view === 'welcome' ? 'flex' : 'none';
  document.getElementById('viewer').style.display = view === 'viewer' ? 'block' : 'none';
  document.getElementById('editor-wrap').style.display = view === 'editor' ? 'flex' : 'none';
  document.getElementById('btn-edit').style.display = view === 'viewer' ? '' : 'none';
  document.getElementById('btn-save').style.display = view === 'editor' ? '' : 'none';
  document.getElementById('btn-cancel-edit').style.display = view === 'editor' ? '' : 'none';
}

// ── Monaco Editor ──────────────────────────────────────────────────────────
function initMonaco(cb) {
  if (state.monacoLoaded) { cb(); return; }
  require.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.44.0/min/vs' } });
  require(['vs/editor/editor.main'], () => {
    state.monacoLoaded = true;
    monaco.editor.defineTheme('dostolab', {
      base: 'vs-dark', inherit: true,
      rules: [],
      colors: {
        'editor.background': '#161b22',
        'editor.foreground': '#e6edf3',
        'editorLineNumber.foreground': '#484f58',
        'editor.lineHighlightBackground': '#1c2128',
        'editorCursor.foreground': '#7c3aed',
        'editor.selectionBackground': '#7c3aed33',
      }
    });
    cb();
  });
}

function startEdit() {
  state.editing = true;
  showView('editor');
  initMonaco(() => {
    const wrap = document.getElementById('editor-wrap');
    if (state.monacoEditor) { state.monacoEditor.dispose(); }
    state.monacoEditor = monaco.editor.create(wrap, {
      value: state.fileContent || '',
      language: 'markdown',
      theme: 'dostolab',
      fontSize: 14,
      fontFamily: "'JetBrains Mono', monospace",
      wordWrap: 'on',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      lineNumbers: 'on',
      renderWhitespace: 'none',
    });
    // Auto resize
    const obs = new ResizeObserver(() => state.monacoEditor?.layout());
    obs.observe(wrap);
  });
}

async function saveFile() {
  if (!state.currentFile || !state.monacoEditor) return;
  const content = state.monacoEditor.getValue();
  try {
    await api('PUT', '/api/file', { path: state.currentFile, content });
    state.fileContent = content;
    toast('✅ Arquivo salvo!', 'success');
    cancelEdit();
    showViewer(content);
    showView('viewer');
  } catch (e) {
    toast('Erro ao salvar: ' + e.message, 'error');
  }
}

function cancelEdit() {
  state.editing = false;
  showView('viewer');
  if (state.monacoEditor) { state.monacoEditor.dispose(); state.monacoEditor = null; }
}

// ── Delete ─────────────────────────────────────────────────────────────────
async function deleteFile() {
  if (!state.currentFile) return;
  if (!confirm(`Deletar "${state.currentFile}"? Esta ação não pode ser desfeita.`)) return;
  try {
    await api('DELETE', `/api/file?path=${encodeURIComponent(state.currentFile)}`);
    toast('🗑️ Arquivo deletado', 'info');
    state.currentFile = null;
    showView('welcome');
    document.getElementById('toolbar-actions').style.display = 'none';
    document.getElementById('toolbar-path').textContent = 'Selecione um arquivo';
    loadTree();
  } catch (e) {
    toast('Erro ao deletar: ' + e.message, 'error');
  }
}

// ── Commit Gitea ───────────────────────────────────────────────────────────
async function commitGitea() {
  if (!state.currentFile) return;
  const msg = prompt('Mensagem do commit:', `docs: atualiza ${state.currentFile}`);
  if (!msg) return;
  try {
    toast('Enviando para Gitea...', 'info');
    await api('POST', '/api/gitea/commit', { path: state.currentFile, message: msg });
    toast('✅ Commit realizado no Gitea!', 'success');
  } catch (e) {
    toast('Erro no commit: ' + e.message, 'error');
  }
}

// ── New File ───────────────────────────────────────────────────────────────
function showNewFileModal() {
  document.getElementById('modal-title').textContent = 'Novo arquivo';
  document.getElementById('modal-input').value = '';
  document.getElementById('modal-input').placeholder = 'nome-do-arquivo.md';
  document.getElementById('modal-overlay').classList.add('visible');
  document.getElementById('modal-input').focus();
  document.getElementById('modal-confirm').onclick = async () => {
    let name = document.getElementById('modal-input').value.trim();
    if (!name) return;
    if (!name.endsWith('.md')) name += '.md';
    try {
      await api('POST', '/api/file', { path: name, content: `# ${name.replace('.md', '')}\n\n` });
      toast('✅ Arquivo criado!', 'success');
      document.getElementById('modal-overlay').classList.remove('visible');
      await loadTree();
      openFile(name);
    } catch (e) {
      toast('Erro: ' + e.message, 'error');
    }
  };
}

// ── Search ─────────────────────────────────────────────────────────────────
let searchTimer;
function onSearchInput(e) {
  const q = e.target.value.trim();
  const panel = document.getElementById('search-panel');
  if (!q) { panel.classList.remove('visible'); return; }
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    try {
      const { results } = await api('GET', `/api/search?q=${encodeURIComponent(q)}`);
      panel.innerHTML = '';
      if (!results.length) {
        panel.innerHTML = '<div class="search-empty">Nenhum resultado encontrado</div>';
      } else {
        results.forEach(r => {
          const div = document.createElement('div');
          div.className = 'search-result';
          div.innerHTML = `<div class="search-result-name">📄 ${escapeHtml(r.path)}</div><div class="search-result-snippet">${escapeHtml(r.snippet)}</div>`;
          div.addEventListener('click', () => {
            openFile(r.path);
            panel.classList.remove('visible');
            document.getElementById('search-input').value = '';
          });
          panel.appendChild(div);
        });
      }
      panel.classList.add('visible');
    } catch (e) {}
  }, 350);
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Index ──────────────────────────────────────────────────────────────────
async function buildIndex() {
  const btn = document.getElementById('btn-index');
  btn.disabled = true;
  btn.textContent = 'Indexando...';
  toast('Indexando manuais para a IA... aguarde', 'info', 30000);
  try {
    const r = await api('POST', '/api/index');
    toast(`✅ Indexado! ${r.files} arquivos, ${r.chunks} chunks`, 'success', 5000);
    checkStatus();
  } catch (e) {
    toast('Erro na indexação: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg> Indexar IA';
  }
}

// ── Event Listeners ────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadTree();
  checkStatus();

  document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('collapsed');
  });

  document.getElementById('btn-edit').addEventListener('click', startEdit);
  document.getElementById('btn-save').addEventListener('click', saveFile);
  document.getElementById('btn-cancel-edit').addEventListener('click', cancelEdit);
  document.getElementById('btn-delete').addEventListener('click', deleteFile);
  document.getElementById('btn-commit').addEventListener('click', commitGitea);
  document.getElementById('btn-new-file').addEventListener('click', showNewFileModal);
  document.getElementById('btn-index').addEventListener('click', buildIndex);
  document.getElementById('link-index')?.addEventListener('click', buildIndex);

  document.getElementById('search-input').addEventListener('input', onSearchInput);
  document.getElementById('search-input').addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.getElementById('search-panel').classList.remove('visible');
      e.target.value = '';
    }
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('#search-panel') && !e.target.closest('#search-input')) {
      document.getElementById('search-panel').classList.remove('visible');
    }
  });

  // Ctrl+K
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      document.getElementById('search-input').focus();
    }
    if (e.key === 'Escape') {
      document.getElementById('modal-overlay').classList.remove('visible');
    }
  });

  // Modal
  document.getElementById('modal-cancel').addEventListener('click', () => {
    document.getElementById('modal-overlay').classList.remove('visible');
  });
  document.getElementById('modal-overlay').addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.classList.remove('visible');
  });
  document.getElementById('modal-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('modal-confirm').click();
  });

  // Save shortcut
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's' && state.editing) {
      e.preventDefault();
      saveFile();
    }
  });
});
