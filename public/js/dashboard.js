/* PRAGMA Dashboard Client Logic */
'use strict';

let currentFilter = 'all';
let currentSort = 'priority';
let currentCategory = 'all';
let searchQuery = '';
let cachedTasks = [];
let pendingDeleteId = null;

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    t.className = 'toast';
  }, 2600);
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

function closeSidebarOnMobile() {
  document.getElementById('sidebar').classList.remove('open');
}

function showSkeletons() {
  const list = document.getElementById('task-list');
  list.innerHTML = Array.from({ length: 3 }, () => `
    <div class="skeleton-card" aria-hidden="true">
      <div class="skeleton-line"></div>
      <div class="skeleton-line short"></div>
    </div>
  `).join('');
}

async function ensureAuthenticated() {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (!res.ok) {
      window.location.href = '/index.html';
      return null;
    }
    const data = await res.json();
    if (!data.success || !data.user) {
      window.location.href = '/index.html';
      return null;
    }
    document.getElementById('nav-name').textContent = data.user.full_name || data.user.email;
    return data.user;
  } catch {
    window.location.href = '/index.html';
    return null;
  }
}

async function loadStats() {
  try {
    const res = await fetch('/api/tasks/stats', { credentials: 'same-origin' });
    if (res.status === 401) {
      window.location.href = '/index.html';
      return;
    }
    const data = await res.json();
    if (!data.success || !data.stats) return;
    const s = data.stats;

    // Sidebar stats
    document.getElementById('stat-total').textContent = s.total;
    document.getElementById('stat-done').textContent = s.done;
    document.getElementById('stat-urgent').textContent = s.urgent;
    document.getElementById('stat-today').textContent = s.due_today;

    // Dashboard cards
    document.getElementById('card-total').textContent = s.total;
    document.getElementById('card-done').textContent = s.done;
    document.getElementById('card-pending').textContent = s.pending;
    document.getElementById('card-urgent').textContent = s.urgent;
    document.getElementById('card-overdue').textContent = s.overdue;
    document.getElementById('card-today').textContent = s.due_today;

    // Completion percentage
    document.getElementById('completion-pct').textContent = `${s.completion_pct}%`;
    document.getElementById('completion-fill').style.width = `${s.completion_pct}%`;
  } catch {
    // Non-fatal
  }
}

async function loadTasks() {
  showSkeletons();
  const params = new URLSearchParams({
    filter: currentFilter,
    sort: currentSort,
    category: currentCategory,
  });
  if (searchQuery) params.set('q', searchQuery);

  try {
    const res = await fetch(`/api/tasks?${params.toString()}`, {
      credentials: 'same-origin',
    });
    if (res.status === 401) {
      window.location.href = '/index.html';
      return;
    }
    const data = await res.json();
    if (!data.success) {
      showToast(data.error || 'Failed to load tasks', true);
      return;
    }
    cachedTasks = data.tasks || [];
    renderTasks(cachedTasks);
  } catch {
    document.getElementById('task-list').innerHTML =
      '<div class="empty-state"><p>Connection error while loading tasks</p></div>';
  }
}

function renderTasks(tasks) {
  const list = document.getElementById('task-list');
  if (!tasks.length) {
    list.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
        <p>Nothing here yet — add your first task</p>
      </div>`;
    return;
  }

  const priMap = { 3: 'high', 2: 'medium', 1: 'low' };
  const priLabel = { 3: 'High', 2: 'Medium', 1: 'Low' };

  list.innerHTML = tasks
    .map((t) => {
      const done = t.status === 'done';
      const overdue = Boolean(t.is_overdue);
      const dueToday = Boolean(t.is_due_today);
      const dueClass = overdue ? 'overdue' : dueToday ? 'today' : '';
      const duePrefix = overdue ? '⚠ Overdue · ' : dueToday ? 'Today · ' : '';

      return `
        <article class="task-card ${done ? 'done' : ''}" data-id="${t.id}" data-priority="${t.priority}">
          <button type="button"
                  class="task-check ${done ? 'checked' : ''}"
                  aria-label="${done ? 'Reopen task' : 'Mark task completed'}"
                  onclick="toggleTask(${t.id}, '${t.status}')">
            <svg viewBox="0 0 12 12"><polyline points="2 6 5 9 10 3"/></svg>
          </button>
          <div class="task-body">
            <div class="task-title">${escHtml(t.title)}</div>
            ${t.description ? `<div class="task-desc">${escHtml(t.description)}</div>` : ''}
            <div class="task-meta">
              <span class="task-cat">${escHtml(t.category)}</span>
              ${t.due_date ? `<span class="task-due ${dueClass}">${duePrefix}${escHtml(t.due_date)}</span>` : ''}
              <span class="task-pri pri-${priMap[t.priority] || 'medium'}">${priLabel[t.priority] || 'Medium'}</span>
            </div>
          </div>
          <div class="task-actions">
            <button type="button" class="task-action-btn edit" aria-label="Edit task" onclick="openEditModal(${t.id})">
              <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
            </button>
            <button type="button" class="task-action-btn delete" aria-label="Delete task" onclick="openDeleteModal(${t.id})">
              <svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            </button>
          </div>
        </article>`;
    })
    .join('');
}

async function addTask(event) {
  if (event) event.preventDefault();
  const titleEl = document.getElementById('task-title');
  const descEl = document.getElementById('task-desc');
  const category = document.getElementById('task-category').value;
  const priority = Number(document.getElementById('task-priority').value);
  const dueEl = document.getElementById('task-due');

  const title = titleEl.value.trim();
  const description = descEl.value.trim();
  const due_date = dueEl.value || null;

  if (!title) {
    showToast('Please enter a task title', true);
    titleEl.focus();
    return;
  }

  try {
    const res = await fetch('/api/tasks', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description, category, priority, due_date }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      titleEl.value = '';
      descEl.value = '';
      dueEl.value = '';
      showToast('Task added');
      await Promise.all([loadTasks(), loadStats()]);
    } else {
      showToast(data.error || 'Failed to add task', true);
    }
  } catch {
    showToast('Connection error', true);
  }
}

async function toggleTask(id, currentStatus) {
  const nextStatus = currentStatus === 'done' ? 'pending' : 'done';
  try {
    const res = await fetch(`/api/tasks/${id}/status`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(nextStatus === 'done' ? 'Task completed' : 'Task reopened');
      await Promise.all([loadTasks(), loadStats()]);
    } else {
      showToast(data.error || 'Failed to update task', true);
    }
  } catch {
    showToast('Connection error', true);
  }
}

function openEditModal(id) {
  const task = cachedTasks.find((t) => t.id === id);
  if (!task) return;
  document.getElementById('edit-id').value = String(task.id);
  document.getElementById('edit-title').value = task.title;
  document.getElementById('edit-desc').value = task.description || '';
  document.getElementById('edit-category').value = task.category;
  document.getElementById('edit-priority').value = String(task.priority);
  document.getElementById('edit-status').value = task.status;
  document.getElementById('edit-due').value = task.due_date || '';
  document.getElementById('edit-modal').classList.add('open');
}

function closeEditModal() {
  document.getElementById('edit-modal').classList.remove('open');
}

async function saveEditTask(event) {
  event.preventDefault();
  const id = Number(document.getElementById('edit-id').value);
  const title = document.getElementById('edit-title').value.trim();
  const description = document.getElementById('edit-desc').value.trim();
  const category = document.getElementById('edit-category').value;
  const priority = Number(document.getElementById('edit-priority').value);
  const status = document.getElementById('edit-status').value;
  const due_date = document.getElementById('edit-due').value || null;

  if (!title) {
    showToast('Task title is required', true);
    return;
  }

  try {
    const res = await fetch(`/api/tasks/${id}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description, category, priority, status, due_date }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      closeEditModal();
      showToast('Task updated');
      await Promise.all([loadTasks(), loadStats()]);
    } else {
      showToast(data.error || 'Failed to update task', true);
    }
  } catch {
    showToast('Connection error', true);
  }
}

function openDeleteModal(id) {
  pendingDeleteId = id;
  document.getElementById('delete-modal').classList.add('open');
}

function closeDeleteModal() {
  pendingDeleteId = null;
  document.getElementById('delete-modal').classList.remove('open');
}

async function confirmDeleteTask() {
  if (!pendingDeleteId) return;
  const id = pendingDeleteId;
  closeDeleteModal();

  try {
    const res = await fetch(`/api/tasks/${id}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast('Task removed');
      await Promise.all([loadTasks(), loadStats()]);
    } else {
      showToast(data.error || 'Failed to delete task', true);
    }
  } catch {
    showToast('Connection error', true);
  }
}

function setFilter(filter) {
  currentFilter = filter;
  document.querySelectorAll('.sidebar-nav a[data-filter]').forEach((a) => {
    a.classList.toggle('active', a.dataset.filter === filter);
  });
  document.querySelectorAll('.filter-chip[data-filter]').forEach((c) => {
    c.classList.toggle('active', c.dataset.filter === filter);
  });
  closeSidebarOnMobile();
  loadTasks();
}

function onSearchChange() {
  searchQuery = document.getElementById('search-input').value.trim();
  clearTimeout(window.__searchTimer);
  window.__searchTimer = setTimeout(loadTasks, 180);
}

function onSortChange() {
  currentSort = document.getElementById('sort-select').value;
  loadTasks();
}

function onCategoryFilterChange() {
  currentCategory = document.getElementById('category-filter').value;
  loadTasks();
}

async function doLogout() {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
  } catch {
    // Ignore
  }
  window.location.href = '/index.html';
}

// Initialize Dashboard
(async function init() {
  document.getElementById('today-date').textContent = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const user = await ensureAuthenticated();
  if (!user) return;
  await Promise.all([loadTasks(), loadStats()]);
})();
