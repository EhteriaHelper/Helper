/*
  Materials Tracker - localStorage-based tracker
  Data model (all arrays except inventory):
  - characters: [{ id, name, rarity|null, type|null, level:number|null, stars:number|null, dupes:number|null, imageDataUrl|null, imageUrl|null }]
  - resources: [{ id, name, category|null, quality|null, defaultQty|null }]
  - inventory: { [resourceId]: ownedQtyNumber }
  - assignments: [{ id, characterId, resourceId, quantity, complete?: boolean }]
  Optional seed: data/seed.json with { characters: [{ name, imageUrl? }], resources: [{ name, defaultQty? }] }
*/

(function () {
  // ---------- Utilities ----------
  const byId = (id) => document.getElementById(id);
  const select = (sel, root = document) => root.querySelector(sel);
  const selectAll = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function numberOrZero(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  // ---------- Storage ----------
  const STORAGE_KEYS = {
    characters: 'mt_characters',
    resources: 'mt_resources',
    inventory: 'mt_inventory',
    assignments: 'mt_assignments',
    templates: 'mt_templates',
    todoList: 'mt_todoList',
    categories: 'mt_categories',
  };

  const store = {
    getCharacters() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.characters) || '[]'); },
    setCharacters(list) { localStorage.setItem(STORAGE_KEYS.characters, JSON.stringify(list)); },

    getResources() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.resources) || '[]'); },
    setResources(list) { localStorage.setItem(STORAGE_KEYS.resources, JSON.stringify(list)); },

    getInventory() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.inventory) || '{}'); },
    setInventory(map) { localStorage.setItem(STORAGE_KEYS.inventory, JSON.stringify(map)); },

    getAssignments() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.assignments) || '[]'); },
    setAssignments(list) { localStorage.setItem(STORAGE_KEYS.assignments, JSON.stringify(list)); },

    getTemplates() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.templates) || '[]'); },
    setTemplates(list) { localStorage.setItem(STORAGE_KEYS.templates, JSON.stringify(list)); },

    getTodoList() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.todoList) || '[]'); },
    setTodoList(list) { localStorage.setItem(STORAGE_KEYS.todoList, JSON.stringify(list)); },

    getCategories() { return JSON.parse(localStorage.getItem(STORAGE_KEYS.categories) || '["Standard", "Event", "Union"]'); },
    setCategories(list) { localStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(list)); },

    resetAll() {
      Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
    },

    export() {
      return JSON.stringify({
        characters: this.getCharacters(),
        resources: this.getResources(),
        inventory: this.getInventory(),
        assignments: this.getAssignments(),
        templates: this.getTemplates(),
        todoList: this.getTodoList(),
        categories: this.getCategories(),
        version: 1,
        exportedAt: new Date().toISOString(),
      }, null, 2);
    },

    import(jsonText) {
      const data = JSON.parse(jsonText);
      if (!data || typeof data !== 'object') throw new Error('Invalid data');
      this.setCharacters(Array.isArray(data.characters) ? data.characters : []);
      this.setResources(Array.isArray(data.resources) ? data.resources : []);
      this.setInventory(data.inventory && typeof data.inventory === 'object' ? data.inventory : {});
      this.setAssignments(Array.isArray(data.assignments) ? data.assignments : []);
      this.setTemplates(Array.isArray(data.templates) ? data.templates : []);
      this.setTodoList(Array.isArray(data.todoList) ? data.todoList : []);
      this.setCategories(Array.isArray(data.categories) ? data.categories : ['Standard', 'Event', 'Union']);
    }
  };

  // ---------- Tabs ----------
  function setupTabs() {
    const tabs = selectAll('.tab');
    tabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        tabs.forEach((b) => b.classList.remove('active'));
        selectAll('.panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        const target = btn.getAttribute('data-target');
        const panel = select(target);
        if (panel) panel.classList.add('active');
      });
    });
  }

  // ---------- Characters UI ----------
  async function onCharacterSubmit(e) {
    e.preventDefault();
    const nameInput = byId('character-name');
    const raritySelect = byId('character-rarity');
    const typeSelect = byId('character-type');
    const levelInput = byId('character-level');
    const starsInput = byId('character-stars');
    const dupesInput = byId('character-dupes');
    const imageInput = byId('character-image');
    const name = nameInput.value.trim();
    if (!name) return;

    let imageDataUrl = null;
    if (imageInput.files && imageInput.files[0]) {
      imageDataUrl = await readFileAsDataUrl(imageInput.files[0]);
    }

    const characters = store.getCharacters();
    const newChar = {
      id: generateId('char'),
      name,
      rarity: normalizeRarity(raritySelect.value),
      type: normalizeType(typeSelect.value),
      level: clampOrNull(levelInput.value, 1, 50),
      stars: clampOrNull(starsInput.value, 2, 6),
      dupes: clampOrNull(dupesInput.value, 0, 5),
      imageDataUrl
    };
    characters.push(newChar);
    store.setCharacters(characters);

    nameInput.value = '';
    raritySelect.value = '';
    typeSelect.value = '';
    levelInput.value = '';
    starsInput.value = '';
    dupesInput.value = '';
    imageInput.value = '';

    renderCharacters();
    refreshAssignmentSelectors();
    // Apply template if selected
    await tryApplyTemplateToCharacter(newChar.id, byId('character-template').value);
  }

  function renderCharacters() {
    const listEl = byId('character-list');
    const emptyEl = byId('characters-empty');
    const rawCharacters = store.getCharacters();
    const rarityFilter = normalizeRarity(byId('character-filter-rarity')?.value ?? '');
    const typeFilter = normalizeType(byId('character-filter-type')?.value ?? '');
    const characters = rawCharacters.filter((c) => {
      const rarityOk = !rarityFilter || c.rarity === rarityFilter;
      const typeOk = !typeFilter || c.type === typeFilter;
      return rarityOk && typeOk;
    });
    listEl.innerHTML = '';
    if (characters.length === 0) {
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    for (const ch of characters) {
      const li = document.createElement('li');
      li.className = 'grid-item card';
      const imgSrc = ch.imageDataUrl || ch.imageUrl || ('data:image/svg+xml;utf8,' + encodeURIComponent(placeholderAvatarSvg(ch.name)));
      li.innerHTML = `
        <img class="avatar" alt="${escapeHtml(ch.name)}" src="${imgSrc}" />
        <div>
          <div class="title">${escapeHtml(ch.name)}</div>
          <div class="chips">
            ${renderRarityChip(ch.rarity)}
            ${renderTypeChip(ch.type)}
          </div>
          <div class="meta">
            ${renderIfNumber('Lv', ch.level)}
            ${renderStarBar(ch.stars)}
            ${renderIfNumber('Dupes', ch.dupes)}
          </div>
          <div class="muted">ID: ${ch.id}</div>
        </div>
        <div class="actions">
          <button class="btn small" data-action="edit" title="Rename">Edit</button>
          <button class="btn small danger" data-action="delete" title="Remove">Delete</button>
        </div>
      `;
      li.querySelector('[data-action="delete"]').addEventListener('click', () => {
        deleteCharacter(ch.id);
      });
      li.querySelector('[data-action="edit"]').addEventListener('click', () => openCharacterModal(ch.id));
      listEl.appendChild(li);
    }
  }

  function deleteCharacter(characterId) {
    if (!confirm('Delete this character? Assigned resources will also be removed.')) return;
    const chars = store.getCharacters().filter((c) => c.id !== characterId);
    store.setCharacters(chars);
    const assignments = store.getAssignments().filter((a) => a.characterId !== characterId);
    store.setAssignments(assignments);
    renderCharacters();
    renderAssignments();
    renderDashboard();
    refreshAssignmentSelectors();
  }

  // ---------- Resources UI ----------
  function onResourceSubmit(e) {
    e.preventDefault();
    const nameInput = byId('resource-name');
    const categoryInput = byId('resource-category');
    const qualitySelect = byId('resource-quality');
    const defaultQtyInput = byId('resource-default-qty');
    const name = nameInput.value.trim();
    if (!name) return;
    const resources = store.getResources();
    const quality = normalizeQuality(qualitySelect.value);
    resources.push({ id: generateId('res'), name, category: (categoryInput.value || '').trim() || null, quality, defaultQty: defaultQtyInput.value ? numberOrZero(defaultQtyInput.value) : null });
    store.setResources(resources);
    nameInput.value = '';
    categoryInput.value = '';
    qualitySelect.value = '';
    defaultQtyInput.value = '';
    renderResources();
    renderInventory();
    renderAssignments();
    renderDashboard();
    refreshAssignmentSelectors();
    refreshTodoResourceSelectors();
    refreshTodoRewardTypeFilter();
    refreshCategorySelectors();
  }

  function renderResources() {
    const tbody = select('#resources-table tbody');
    const emptyEl = byId('resources-empty');
    const resources = store.getResources();
    tbody.innerHTML = '';
    if (resources.length === 0) {
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    // Group by category and sort
    const groups = {};
    for (const r of resources) {
      const cat = (r.category && String(r.category).trim()) || 'Uncategorized';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(r);
    }
    const categoryNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
    for (const cat of categoryNames) {
      const trGroup = document.createElement('tr');
      trGroup.className = 'group-row';
      trGroup.innerHTML = `<td colspan="5">${escapeHtml(cat)}</td>`;
      tbody.appendChild(trGroup);
      const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
      const items = groups[cat]
        .slice()
        .sort((a, b) => {
          const qa = qualityOrder[a.quality] ?? 99;
          const qb = qualityOrder[b.quality] ?? 99;
          if (qa !== qb) return qa - qb;
          return a.name.localeCompare(b.name);
        });
      for (const r of items) {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(r.name)}</td>
          <td>${escapeHtml(r.category || '')}</td>
          <td>${renderQualityBadge(r.quality)}</td>
          <td>${r.defaultQty ?? ''}</td>
          <td class="actions">
            <button class="btn small" data-action="edit">Edit</button>
            <button class="btn small danger" data-action="delete">Delete</button>
          </td>
        `;
        tr.querySelector('[data-action="delete"]').addEventListener('click', () => deleteResource(r.id));
        tr.querySelector('[data-action="edit"]').addEventListener('click', () => editResource(r.id));
        tbody.appendChild(tr);
      }
    }
  }

  function deleteResource(resourceId) {
    if (!confirm('Delete this resource? It will be removed from inventory and assignments.')) return;
    const resources = store.getResources().filter((r) => r.id !== resourceId);
    store.setResources(resources);
    const inv = store.getInventory();
    delete inv[resourceId];
    store.setInventory(inv);
    const assignments = store.getAssignments().filter((a) => a.resourceId !== resourceId);
    store.setAssignments(assignments);
    renderResources();
    renderInventory();
    renderAssignments();
    renderDashboard();
    refreshAssignmentSelectors();
    refreshTodoResourceSelectors();
    refreshTodoRewardTypeFilter();
    refreshCategorySelectors();
  }

  function editResource(resourceId) {
    const resources = store.getResources();
    const res = resources.find((r) => r.id === resourceId);
    if (!res) return;
    openResourceModal(res);
  }

  function openResourceModal(resource) {
    byId('resource-edit-id').value = resource.id;
    byId('resource-edit-name').value = resource.name;
    byId('resource-edit-category').value = resource.category ?? '';
    byId('resource-edit-quality').value = resource.quality || 'Blue';
    byId('resource-edit-default').value = resource.defaultQty ?? '';
    toggleResourceModal(true);
  }

  function toggleResourceModal(show) {
    const modal = byId('resource-modal');
    if (show) {
      modal.classList.add('show');
      modal.setAttribute('aria-hidden', 'false');
    } else {
      modal.classList.remove('show');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  // ---------- Inventory UI ----------
  function renderInventory() {
    const resources = store.getResources();
    const inv = store.getInventory();
    const list = byId('inventory-list');
    const emptyEl = byId('inventory-empty');
    list.innerHTML = '';
    if (resources.length === 0) {
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;
    // Group by category, sortable and collapsible
    const groups = {};
    for (const r of resources) {
      const cat = (r.category && String(r.category).trim()) || 'Uncategorized';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(r);
    }
    const categoryNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
    for (const cat of categoryNames) {
      const groupEl = document.createElement('div');
      groupEl.className = 'inv-group';
      const collapsed = localStorage.getItem(`mt_inv_collapsed_${cat}`) === '1';
      if (collapsed) groupEl.classList.add('collapsed');
      groupEl.innerHTML = `
        <div class="inv-header" data-cat="${escapeHtml(cat)}">
          <i class="caret"></i>
          <div class="inv-title">${escapeHtml(cat)}</div>
        </div>
        <div class="inv-content" ${collapsed ? 'style="display:none"' : ''}></div>
      `;
      const content = groupEl.querySelector('.inv-content');
      const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
      const items = groups[cat]
        .slice()
        .sort((a, b) => {
          const qa = qualityOrder[a.quality] ?? 99;
          const qb = qualityOrder[b.quality] ?? 99;
          if (qa !== qb) return qa - qb;
          return a.name.localeCompare(b.name);
        });
      const grid = document.createElement('div');
      grid.className = 'inventory-grid';
      for (const r of items) {
        const wrapper = document.createElement('div');
        wrapper.className = 'inventory-item';
        wrapper.innerHTML = `
          <label for="inv-${r.id}">${escapeHtml(r.name)} ${renderQualityBadge(r.quality)}</label>
          <input id="inv-${r.id}" type="number" min="0" step="1" value="${inv[r.id] ?? 0}" />
        `;
        grid.appendChild(wrapper);
      }
      content.appendChild(grid);
      list.appendChild(groupEl);
    }

    // Toggle collapse
    selectAll('.inv-header').forEach((hdr) => {
      hdr.addEventListener('click', () => {
        const cat = hdr.getAttribute('data-cat');
        const group = hdr.parentElement;
        const content = group.querySelector('.inv-content');
        const nowCollapsed = !group.classList.contains('collapsed');
        group.classList.toggle('collapsed', nowCollapsed);
        content.style.display = nowCollapsed ? 'none' : '';
        localStorage.setItem(`mt_inv_collapsed_${cat}`, nowCollapsed ? '1' : '0');
      });
    });
  }

  function onInventorySubmit(e) {
    e.preventDefault();
    const fields = selectAll('#inventory-list input');
    const inv = {};
    for (const input of fields) {
      const resourceId = input.id.replace('inv-', '');
      inv[resourceId] = numberOrZero(input.value);
    }
    store.setInventory(inv);
    renderAssignments();
    renderDashboard();
  }

  // ---------- Assignments UI ----------
  function refreshAssignmentSelectors() {
    const charSel = byId('assignment-character');
    const resSel = byId('assignment-resource');
    const characters = store.getCharacters();
    const resources = store.getResources();
    const existingChar = charSel.value;
    const existingRes = resSel.value;

    // Sort characters by Type (ASC) then Name (ASC); empty types last
    const sortedChars = characters.slice().sort((a, b) => {
      const at = (a.type || 'zzzz').toString();
      const bt = (b.type || 'zzzz').toString();
      const tCmp = at.localeCompare(bt);
      if (tCmp !== 0) return tCmp;
      return a.name.localeCompare(b.name);
    });
    charSel.innerHTML = '';
    for (const c of sortedChars) {
      const opt = document.createElement('option');
      opt.value = c.id; opt.textContent = c.name;
      charSel.appendChild(opt);
    }
    // Restore previous selection if possible
    if (existingChar && sortedChars.some(c => c.id === existingChar)) {
      charSel.value = existingChar;
    }

    function filteredSortedResourcesForChar(selectedCharId) {
      const character = characters.find(c => c.id === selectedCharId);
      const charType = character?.type || null;
      const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
      const filtered = resources.filter((r) => {
        const cat = (r.category || '').toString();
        if (/prowess/i.test(cat)) {
          if (!charType) return false;
          const expected = `${charType} Prowess`;
          return cat.toLowerCase() === expected.toLowerCase();
        }
        return true;
      });
      return filtered.sort((a, b) => {
        const ac = (a.category && String(a.category).trim()) || 'Uncategorized';
        const bc = (b.category && String(b.category).trim()) || 'Uncategorized';
        const catCmp = ac.localeCompare(bc);
        if (catCmp !== 0) return catCmp;
        const qa = qualityOrder[a.quality] ?? 99;
        const qb = qualityOrder[b.quality] ?? 99;
        if (qa !== qb) return qa - qb;
        return a.name.localeCompare(b.name);
      });
    }

    function populateResources() {
      const sortedResources = filteredSortedResourcesForChar(charSel.value);
      resSel.innerHTML = '';
      for (const r of sortedResources) {
        const opt = document.createElement('option');
        opt.value = r.id;
        opt.textContent = resourceDisplayName(r);
        resSel.appendChild(opt);
      }
      // Restore prev selection if compatible
      if (existingRes && sortedResources.some(r => r.id === existingRes)) {
        resSel.value = existingRes;
      }
    }

    // Populate resources based on current (or restored) char selection
    populateResources();

    // Prefill default qty when resource changes
    resSel.onchange = () => {
      const r = resources.find((x) => x.id === resSel.value);
      const qtyInput = byId('assignment-qty');
      if (r && (r.defaultQty ?? null) !== null && (!qtyInput.value || qtyInput.value === '0')) {
        qtyInput.value = r.defaultQty;
      }
    };
    // Recompute resource options when character changes
    charSel.onchange = () => {
      populateResources();
      // also trigger default qty logic for first item
      resSel.onchange?.();
    };

    const emptyEl = byId('assignments-empty');
    emptyEl.hidden = characters.length > 0 && resources.length > 0;
    
    // Also refresh to-do resource selectors
    refreshTodoResourceSelectors();
    refreshTodoRewardTypeFilter();
    refreshCategorySelectors();
  }

  function onAssignmentSubmit(e) {
    e.preventDefault();
    const characterId = byId('assignment-character').value;
    const resourceId = byId('assignment-resource').value;
    const quantity = numberOrZero(byId('assignment-qty').value);
    if (!characterId || !resourceId) return;
    const list = store.getAssignments();
    list.push({ id: generateId('asg'), characterId, resourceId, quantity, complete: false });
    store.setAssignments(list);
    byId('assignment-qty').value = '';
    renderAssignments();
    renderDashboard();
  }

  function renderAssignments() {
    const tbody = select('#assignments-table tbody');
    const assignments = store.getAssignments();
    const hideCompleted = localStorage.getItem('mt_hide_completed') === '1';
    const characters = indexById(store.getCharacters());
    const resources = indexById(store.getResources());
    const inventory = store.getInventory();
    tbody.innerHTML = '';

    for (const a of assignments) {
      if (hideCompleted && a.complete) continue;
      const ch = characters[a.characterId];
      const r = resources[a.resourceId];
      if (!ch || !r) continue;
      const owned = numberOrZero(inventory[a.resourceId] ?? 0);
      const deficit = a.complete ? 0 : Math.max(0, a.quantity - owned);
      const tr = document.createElement('tr');
      tr.className = a.complete ? 'row-complete' : '';
      tr.innerHTML = `
        <td>${escapeHtml(ch.name)}</td>
        <td>${escapeHtml(r.name)} ${renderQualityBadge(r.quality)}</td>
        <td>${a.quantity}</td>
        <td>${owned}</td>
        <td>${deficit}</td>
        <td><input type="checkbox" ${a.complete ? 'checked' : ''} data-action="toggle-complete" aria-label="Mark complete"/></td>
        <td class="actions">
          <button class="btn small" data-action="edit">Edit</button>
          <button class="btn small danger" data-action="delete">Delete</button>
        </td>
      `;
      tr.querySelector('[data-action="delete"]').addEventListener('click', () => deleteAssignment(a.id));
      tr.querySelector('[data-action="edit"]').addEventListener('click', () => editAssignment(a.id));
      tr.querySelector('[data-action="toggle-complete"]').addEventListener('change', (ev) => toggleAssignmentComplete(a.id, ev.target.checked));
      tbody.appendChild(tr);
    }
  }

  function deleteAssignment(assignmentId) {
    const list = store.getAssignments().filter((a) => a.id !== assignmentId);
    store.setAssignments(list);
    renderAssignments();
    renderDashboard();
  }

  function editAssignment(assignmentId) {
    const list = store.getAssignments();
    const a = list.find((x) => x.id === assignmentId);
    if (!a) return;
    const qtyStr = prompt('Needed quantity:', String(a.quantity));
    if (qtyStr === null) return;
    const quantity = numberOrZero(qtyStr);
    const updated = list.map((x) => x.id === assignmentId ? { ...x, quantity } : x);
    store.setAssignments(updated);
    renderAssignments();
    renderDashboard();
  }

  function toggleAssignmentComplete(assignmentId, isComplete) {
    const list = store.getAssignments().map((x) => x.id === assignmentId ? { ...x, complete: !!isComplete } : x);
    store.setAssignments(list);
    renderAssignments();
    renderDashboard();
  }

  // ---------- Dashboard ----------
  function renderDashboard() {
    const tbody = select('#dashboard-table tbody');
    const resources = store.getResources();
    const inv = store.getInventory();
    const asg = store.getAssignments();
    const emptyEl = byId('dashboard-empty');
    tbody.innerHTML = '';

    if (resources.length === 0) {
      emptyEl.hidden = false;
      return;
    }

    const neededByResource = {};
    for (const a of asg) {
      if (a.complete) continue;
      neededByResource[a.resourceId] = (neededByResource[a.resourceId] || 0) + numberOrZero(a.quantity);
    }

    // Group resources by category for display
    const groups = {};
    for (const r of resources) {
      const cat = (r.category && String(r.category).trim()) || 'Uncategorized';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(r);
    }
    const categoryNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
    for (const cat of categoryNames) {
      const trGroup = document.createElement('tr');
      trGroup.className = 'group-row';
      trGroup.innerHTML = `<td colspan="4">${escapeHtml(cat)}</td>`;
      tbody.appendChild(trGroup);
      const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
      const items = groups[cat]
        .slice()
        .sort((a, b) => {
          const qa = qualityOrder[a.quality] ?? 99;
          const qb = qualityOrder[b.quality] ?? 99;
          if (qa !== qb) return qa - qb;
          return a.name.localeCompare(b.name);
        });
      for (const r of items) {
        const owned = numberOrZero(inv[r.id] ?? 0);
        const needed = numberOrZero(neededByResource[r.id] || 0);
        const deficit = Math.max(0, needed - owned);
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(r.name)} ${renderQualityBadge(r.quality)}</td>
          <td>${owned}</td>
          <td>${needed}</td>
          <td>${deficit}</td>
        `;
        tbody.appendChild(tr);
      }
    }

    emptyEl.hidden = tbody.children.length > 0;
  }

  // ---------- Helpers ----------
  function indexById(list) {
    const map = {};
    for (const item of list) map[item.id] = item;
    return map;
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function placeholderAvatarSvg(name) {
    const initials = name.trim().split(/\s+/).slice(0, 2).map(s => s[0]?.toUpperCase() || '').join('');
    return `
      <svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'>
        <rect width='100%' height='100%' rx='8' ry='8' fill='#1b2357'/>
        <text x='50%' y='52%' dominant-baseline='middle' text-anchor='middle' font-family='Inter,Arial' font-size='22' fill='#9bb1ff'>${initials}</text>
      </svg>
    `;
  }

  function normalizeQuality(q) {
    const v = String(q || '').trim().toLowerCase();
    if (!v) return null;
    if (v === 'blue') return 'Blue';
    if (v === 'purple') return 'Purple';
    if (v === 'orange') return 'Orange';
    if (v === 'red') return 'Red';
    return null;
  }

  function renderQualityBadge(quality) {
    if (!quality) return '';
    const cls = quality.toLowerCase();
    return `<span class="badge ${cls}">${quality}</span>`;
  }

  function resourceDisplayName(res) {
    const cat = res.category ? `[${res.category}] ` : '';
    return `${cat}${res.name}${res.quality ? ` (${res.quality})` : ''}`;
  }

  function normalizeRarity(r) {
    const v = String(r || '').trim().toUpperCase();
    if (!v) return null;
    if (['R', 'SR', 'SSR'].includes(v)) return v;
    return null;
  }

  function normalizeType(t) {
    const v = String(t || '').trim().toLowerCase();
    if (!v) return null;
    if (v === 'reason') return 'Reason';
    if (v === 'hollow') return 'Hollow';
    if (v === 'odd') return 'Odd';
    if (v === 'disorder') return 'Disorder';
    if (v === 'constant') return 'Constant';
    return null;
  }

  function renderRarityChip(rarity) {
    if (!rarity) return '';
    const cls = rarity.toLowerCase();
    return `<span class="chip rarity-${cls}">${rarity}</span>`;
  }

  function renderTypeChip(type) {
    if (!type) return '';
    const cls = type.toLowerCase();
    return `<span class="chip type-${cls}">${type}</span>`;
  }

  function clampOrNull(value, min, max) {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    let num = Number(value);
    if (!Number.isFinite(num)) return null;
    if (min !== undefined) num = Math.max(min, num);
    if (max !== undefined) num = Math.min(max, num);
    return Math.round(num);
  }

  function renderIfNumber(label, value) {
    if (value === undefined || value === null || value === '') return '';
    return `<span>${label}: ${value}</span>`;
  }

  function renderStarBar(stars) {
    if (stars === undefined || stars === null || stars === '') return '';
    const n = Math.max(0, Math.min(6, Math.round(Number(stars))));
    const items = Array.from({ length: 6 }, (_, i) => `<i class="star ${i < n ? 'filled' : ''}"></i>`).join('');
    return `<span class="stars" title="${n} stars">${items}</span>`;
  }

  // ---------- Character Modal ----------
  function openCharacterModal(characterId) {
    const ch = store.getCharacters().find((c) => c.id === characterId);
    if (!ch) return;
    byId('character-edit-id').value = ch.id;
    byId('character-edit-name').value = ch.name;
    byId('character-edit-rarity').value = ch.rarity ?? '';
    byId('character-edit-type').value = ch.type ?? '';
    byId('character-edit-level').value = ch.level ?? '';
    byId('character-edit-stars').value = ch.stars ?? '';
    byId('character-edit-dupes').value = ch.dupes ?? '';
    byId('character-edit-image').value = '';
    byId('character-edit-clear-image').checked = false;
    toggleCharacterModal(true);
  }

  function toggleCharacterModal(show) {
    const modal = byId('character-modal');
    if (show) {
      modal.classList.add('show');
      modal.setAttribute('aria-hidden', 'false');
    } else {
      modal.classList.remove('show');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  // ---------- Export/Import/Reset ----------
  function setupDataUtilities() {
    byId('export-btn').addEventListener('click', () => {
      const blob = new Blob([store.export()], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `materials-tracker-${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    byId('import-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      try {
        store.import(text);
      } catch (err) {
        alert('Failed to import: ' + (err?.message || err));
        return;
      }
      renderAll();
      e.target.value = '';
    });

    byId('reset-btn').addEventListener('click', async () => {
      if (!confirm('This will clear all tracker data in this browser. Continue?')) return;
      store.resetAll();
      await trySeedFromFile();
      renderAll();
      const hasAnyData = store.getCharacters().length > 0 || store.getResources().length > 0;
      if (!hasAnyData) {
        alert('Reset complete. No seed data found or seed failed to load. Ensure data/seed.json is accessible (use a local server, not file://).');
      }
    });
  }

  // ---------- Init ----------
  async function trySeedFromFile() {
    // Only seed if there is no existing data
    const hasAnyData = store.getCharacters().length > 0
      || store.getResources().length > 0
      || store.getAssignments().length > 0
      || store.getTodoList().length > 0
      || Object.keys(store.getInventory()).length > 0;
    if (hasAnyData) return;

    try {
      const res = await fetch('data/seed.json', { cache: 'no-store' });
      if (!res.ok) return;
      const seed = await res.json();
      if (!seed || typeof seed !== 'object') return;

      const seededCharacters = Array.isArray(seed.characters) ? seed.characters : [];
      const seededResources = Array.isArray(seed.resources) ? seed.resources : [];
      const seededCategories = Array.isArray(seed.categories) ? seed.categories : ['Standard', 'Event', 'Union', 'Arena'];
      const seededTodoList = Array.isArray(seed.todoList) ? seed.todoList : [];

      const characters = seededCharacters.map((c) => ({
        id: c.id || generateId('char'),
        name: String(c.name || '').trim(),
        rarity: normalizeRarity(c.rarity),
        type: normalizeType(c.type),
        level: clampOrNull(c.level, 1, 50),
        stars: clampOrNull(c.stars, 2, 6),
        dupes: clampOrNull(c.dupes, 0, 5),
        imageDataUrl: null,
        imageUrl: c.imageUrl ? String(c.imageUrl) : null,
      })).filter((c) => c.name);

      const resources = seededResources.map((r) => ({
        id: r.id || generateId('res'),
        name: String(r.name || '').trim(),
        category: (r.category || '').trim() || null,
        quality: normalizeQuality(r.quality),
        defaultQty: (r.defaultQty ?? '') === '' ? null : numberOrZero(r.defaultQty),
      })).filter((r) => r.name);

      const templates = Array.isArray(seed.templates) ? seed.templates : [];
      if (templates.length) {
        // Normalize template lines to use resourceId and quantity
        const normalized = templates.map((t) => ({
          id: t.id || generateId('tpl'),
          name: String(t.name || '').trim() || 'Untitled Template',
          lines: Array.isArray(t.lines) ? t.lines
            .map((ln) => ({ resourceId: ln.resourceId, quantity: numberOrZero(ln.quantity) }))
            .filter((ln) => ln.resourceId && ln.quantity >= 0) : []
        }));
        store.setTemplates(normalized);
      }

      // Seed categories
      if (seededCategories.length > 0) {
        store.setCategories(seededCategories);
      }

      if (characters.length === 0 && resources.length === 0) return;

      store.setCharacters(characters);
      store.setResources(resources);
      
      // Seed to-do list if resources exist
      if (seededTodoList.length > 0 && resources.length > 0) {
        // Normalize to-do items to ensure they have valid resource references
        const normalizedTodoList = seededTodoList.map((todo) => {
          // Filter out rewards that reference non-existent resources
          const validRewards = todo.rewards.filter((reward) => 
            resources.some((r) => r.id === reward.resourceId)
          );
          
          return {
            id: todo.id || generateId('todo'),
            name: String(todo.name || '').trim() || 'Untitled Task',
            category: seededCategories.includes(todo.category) ? todo.category : 'Standard',
            frequency: ['Daily', 'Weekly', 'Monthly', 'Seasonal'].includes(todo.frequency) ? todo.frequency : 'Daily',
            rewards: validRewards.length > 0 ? validRewards : [],
            complete: false,
            createdAt: todo.createdAt || new Date().toISOString()
          };
        }).filter((todo) => todo.name && todo.rewards.length > 0); // Only keep valid to-do items
        
        if (normalizedTodoList.length > 0) {
          store.setTodoList(normalizedTodoList);
        }
      }
      
      // inventory/assignments left empty by default
      
      // Refresh to-do resource selectors after seeding
      refreshTodoResourceSelectors();
      refreshTodoRewardTypeFilter();
      refreshCategorySelectors();
    } catch (_) {
      // ignore seeding errors (likely due to file:// or missing file)
    }
  }

  function renderAll() {
    renderCharacters();
    renderResources();
    renderInventory();
    renderTemplates();
    refreshTemplateSelector();
    refreshAssignmentSelectors();
    renderAssignments();
    renderTodoList();
    renderCategories();
    renderDashboard();
  }

  async function ensureStarterTemplates() {
    // Only add if no templates exist yet
    if (store.getTemplates().length > 0) return;
    const resources = store.getResources();
    if (resources.length === 0) return;

    const TYPES = ['Reason', 'Odd', 'Disorder', 'Hollow', 'Constant'];
    const QUALITY_TO_MULT = { Blue: 1, Purple: 1, Orange: 1 }; // just to iterate quality labels
    function findResourceId(type, quality) {
      const cat = `${type} Prowess`;
      const r = resources.find((x) => (x.category || '').toLowerCase() === cat.toLowerCase() && x.quality === quality);
      return r?.id || null;
    }

    const starters = [];
    for (const t of TYPES) {
      const rBlue = findResourceId(t, 'Blue');
      const rPurple = findResourceId(t, 'Purple');
      const rOrange = findResourceId(t, 'Orange');
      if (!rBlue || !rPurple || !rOrange) continue; // skip types without the required resources

      starters.push({
        name: `${t} R starter`,
        lines: [
          { resourceId: rBlue, quantity: 1320 },
          { resourceId: rPurple, quantity: 435 },
          { resourceId: rOrange, quantity: 105 },
        ],
      });
      starters.push({
        name: `${t} SR starter`,
        lines: [
          { resourceId: rBlue, quantity: 2640 },
          { resourceId: rPurple, quantity: 870 },
          { resourceId: rOrange, quantity: 210 },
        ],
      });
      starters.push({
        name: `${t} SSR starter`,
        lines: [
          { resourceId: rBlue, quantity: 3960 },
          { resourceId: rPurple, quantity: 1305 },
          { resourceId: rOrange, quantity: 315 },
        ],
      });
    }

    if (starters.length) {
      const existing = store.getTemplates();
      const withIds = starters.map((s) => ({ id: generateId('tpl'), ...s }));
      store.setTemplates(existing.concat(withIds));
      renderTemplates();
      refreshTemplateSelector();
    }
  }

  // ---------- Templates ----------
  function renderTemplates() {
    const tbody = select('#templates-table tbody');
    if (!tbody) return;
    const templates = store.getTemplates();
    const resources = indexById(store.getResources());
    tbody.innerHTML = '';
    for (const t of templates) {
      const tr = document.createElement('tr');
      const linesText = t.lines.map((ln) => resources[ln.resourceId] ? `${escapeHtml(resources[ln.resourceId].name)} × ${ln.quantity}` : '(missing)').join(', ');
      tr.innerHTML = `
        <td>${escapeHtml(t.name)}</td>
        <td><small class="muted">${linesText || 'No lines'}</small></td>
        <td class="actions">
          <button class="btn small" data-action="edit">Edit</button>
          <button class="btn small danger" data-action="delete">Delete</button>
        </td>
      `;
      tr.querySelector('[data-action="delete"]').addEventListener('click', () => deleteTemplate(t.id));
      tr.querySelector('[data-action="edit"]').addEventListener('click', () => loadTemplateIntoForm(t.id));
      tbody.appendChild(tr);
    }
  }

  function refreshTemplateSelector() {
    const sel = byId('character-template');
    if (!sel) return;
    const current = sel.value;
    const templates = store.getTemplates();
    sel.innerHTML = '<option value="">None</option>';
    for (const t of templates) {
      const opt = document.createElement('option');
      opt.value = t.id; opt.textContent = t.name; sel.appendChild(opt);
    }
    if (current && templates.some(t => t.id === current)) sel.value = current;
  }

  function addTemplateLineRow(resourceId = '', quantity = '') {
    const tbody = select('#template-lines tbody');
    const tr = document.createElement('tr');
    const allResources = store.getResources();
    const sorted = allResources.slice().sort((a, b) => resourceDisplayName(a).localeCompare(resourceDisplayName(b)));
    const options = ["<option value=''>Select resource</option>", ...sorted.map(r => `<option value='${r.id}' ${r.id === resourceId ? 'selected' : ''}>${resourceDisplayName(r)}</option>`)].join('');
    tr.innerHTML = `
      <td><select>${options}</select></td>
      <td><input type="number" min="0" step="1" value="${quantity}"/></td>
      <td class="actions"><button type="button" class="btn small" data-action="remove">Remove</button></td>
    `;
    tr.querySelector('[data-action="remove"]').addEventListener('click', () => tr.remove());
    tbody.appendChild(tr);
  }

  function saveTemplateFromForm() {
    const name = byId('template-name').value.trim();
    if (!name) return;
    const rows = selectAll('#template-lines tbody tr');
    const lines = rows.map((tr) => {
      const resourceId = tr.querySelector('select').value;
      const qty = numberOrZero(tr.querySelector('input').value);
      return { resourceId, quantity: qty };
    }).filter((ln) => ln.resourceId);
    const list = store.getTemplates();
    const editingId = byId('template-form').getAttribute('data-editing-id');
    if (editingId) {
      const next = list.map((t) => t.id === editingId ? { ...t, name, lines } : t);
      store.setTemplates(next);
      byId('template-form').removeAttribute('data-editing-id');
    } else {
      list.push({ id: generateId('tpl'), name, lines });
      store.setTemplates(list);
    }
    byId('template-name').value = '';
    select('#template-lines tbody').innerHTML = '';
    renderTemplates();
    refreshTemplateSelector();
  }

  function deleteTemplate(templateId) {
    const list = store.getTemplates().filter((t) => t.id !== templateId);
    store.setTemplates(list);
    renderTemplates();
    refreshTemplateSelector();
  }

  function loadTemplateIntoForm(templateId) {
    const t = store.getTemplates().find((x) => x.id === templateId);
    if (!t) return;
    byId('template-name').value = t.name;
    const tbody = select('#template-lines tbody');
    tbody.innerHTML = '';
    for (const ln of t.lines) addTemplateLineRow(ln.resourceId, ln.quantity);
    byId('template-form').setAttribute('data-editing-id', t.id);
  }

  async function tryApplyTemplateToCharacter(characterId, templateId) {
    if (!templateId) return;
    const t = store.getTemplates().find((x) => x.id === templateId);
    if (!t) return;
    const existing = store.getAssignments();
    const toAdd = t.lines.map((ln) => ({ id: generateId('asg'), characterId, resourceId: ln.resourceId, quantity: numberOrZero(ln.quantity), complete: false }));
    store.setAssignments(existing.concat(toAdd));
    renderAssignments();
    renderDashboard();
  }

  // ---------- To-Do List ----------
  function setupTodoList() {
    // Populate resource selectors
    refreshTodoResourceSelectors();
    
    // Add reward button
    byId('add-reward').addEventListener('click', (e) => {
      e.preventDefault();
      addTodoRewardRow();
    });
    
    // Form submission
    byId('todo-form').addEventListener('submit', (e) => {
      e.preventDefault();
      saveTodoFromForm();
    });

    // Populate reward type filter
    refreshTodoRewardTypeFilter();
    
    // Populate category selectors
    refreshCategorySelectors();
    
    // Filter and sort event listeners
    byId('todo-filter-frequency').addEventListener('change', renderTodoList);
    byId('todo-filter-category').addEventListener('change', renderTodoList);
    byId('todo-filter-reward-type').addEventListener('change', renderTodoList);
    byId('todo-sort-frequency').addEventListener('change', renderTodoList);
    byId('todo-filter-clear').addEventListener('click', (e) => {
      e.preventDefault();
      byId('todo-filter-frequency').value = '';
      byId('todo-filter-category').value = '';
      byId('todo-filter-reward-type').value = '';
      byId('todo-sort-frequency').value = 'asc';
      renderTodoList();
    });

    // Hide completed toggle
    const hideCompletedEl = byId('todo-hide-completed');
    if (hideCompletedEl) {
      hideCompletedEl.checked = localStorage.getItem('mt_todo_hide_completed') === '1';
      hideCompletedEl.addEventListener('change', (e) => {
        localStorage.setItem('mt_todo_hide_completed', e.target.checked ? '1' : '0');
        renderTodoList();
      });
    }

    // Category management
    byId('category-form').addEventListener('submit', (e) => {
      e.preventDefault();
      saveCategoryFromForm();
    });

    // Category management collapsible will be set up after categories are rendered
  }

  function refreshTodoResourceSelectors() {
    const resources = store.getResources();
    const selectors = selectAll('.reward-resource');
    
    selectors.forEach(selector => {
      const currentValue = selector.value;
      selector.innerHTML = '<option value="">Select Resource</option>';
      
      // Group resources by category
      const groups = {};
      resources.forEach(resource => {
        const cat = (resource.category && String(resource.category).trim()) || 'Uncategorized';
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(resource);
      });
      
      // Sort categories alphabetically
      const categoryNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
      
      // Add optgroups for each category
      categoryNames.forEach(category => {
        const optgroup = document.createElement('optgroup');
        optgroup.label = category;
        
        // Sort resources within each category by quality and name
        const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
        const sortedResources = groups[category].sort((a, b) => {
          const qa = qualityOrder[a.quality] ?? 99;
          const qb = qualityOrder[b.quality] ?? 99;
          if (qa !== qb) return qa - qb;
          return a.name.localeCompare(b.name);
        });
        
        sortedResources.forEach(resource => {
          const option = document.createElement('option');
          option.value = resource.id;
          option.textContent = `${resource.name} (${resource.quality})`;
          optgroup.appendChild(option);
        });
        
        selector.appendChild(optgroup);
      });
      
      if (currentValue) {
        selector.value = currentValue;
      }
    });
  }

  function refreshTodoRewardTypeFilter() {
    const resources = store.getResources();
    const filterSelect = byId('todo-filter-reward-type');
    if (!filterSelect) return;
    
    const currentValue = filterSelect.value;
    
    // Get unique resource categories
    const categories = new Set();
    resources.forEach(resource => {
      if (resource.category && resource.category.trim()) {
        categories.add(resource.category.trim());
      }
    });
    
    // Clear and repopulate
    filterSelect.innerHTML = '<option value="">All</option>';
    
    // Add category options sorted alphabetically
    Array.from(categories).sort().forEach(category => {
      const option = document.createElement('option');
      option.value = category;
      option.textContent = category;
      filterSelect.appendChild(option);
    });
    
    // Restore previous selection if possible
    if (currentValue && Array.from(categories).includes(currentValue)) {
      filterSelect.value = currentValue;
    }
  }

  function refreshCategorySelectors() {
    const categories = store.getCategories();
    
    // Refresh to-do form category selector
    const todoCategorySelect = byId('todo-category');
    if (todoCategorySelect) {
      const currentValue = todoCategorySelect.value;
      todoCategorySelect.innerHTML = '';
      categories.forEach(category => {
        const option = document.createElement('option');
        option.value = category;
        option.textContent = category;
        todoCategorySelect.appendChild(option);
      });
      if (currentValue && categories.includes(currentValue)) {
        todoCategorySelect.value = currentValue;
      }
    }
    
    // Refresh to-do filter category selector
    const todoFilterCategorySelect = byId('todo-filter-category');
    if (todoFilterCategorySelect) {
      const currentValue = todoFilterCategorySelect.value;
      todoFilterCategorySelect.innerHTML = '<option value="">All</option>';
      categories.forEach(category => {
        const option = document.createElement('option');
        option.value = category;
        option.textContent = category;
        todoFilterCategorySelect.appendChild(option);
      });
      if (currentValue && categories.includes(currentValue)) {
        todoFilterCategorySelect.value = currentValue;
      }
    }
    
    // Refresh to-do edit modal category selector
    const todoEditCategorySelect = byId('todo-edit-category');
    if (todoEditCategorySelect) {
      const currentValue = todoEditCategorySelect.value;
      todoEditCategorySelect.innerHTML = '';
      categories.forEach(category => {
        const option = document.createElement('option');
        option.value = category;
        option.textContent = category;
        todoEditCategorySelect.appendChild(option);
      });
      if (currentValue && categories.includes(currentValue)) {
        todoEditCategorySelect.value = currentValue;
      }
    }
  }

  function saveCategoryFromForm() {
    const name = byId('category-name').value.trim();
    if (!name) return;
    
    const categories = store.getCategories();
    
    // Check if category already exists
    if (categories.includes(name)) {
      alert('Category already exists');
      return;
    }
    
    // Add new category
    categories.push(name);
    store.setCategories(categories);
    
    // Reset form
    byId('category-form').reset();
    
    // Refresh all category selectors and render
    refreshCategorySelectors();
    renderCategories();
  }

  function deleteCategory(categoryName) {
    const todoList = store.getTodoList();
    const usageCount = todoList.filter(todo => todo.category === categoryName).length;
    
    if (usageCount > 0) {
      if (!confirm(`Cannot delete category "${categoryName}" - it is used by ${usageCount} to-do item(s). Please reassign those items first.`)) {
        return;
      }
    }
    
    if (!confirm(`Are you sure you want to delete the category "${categoryName}"?`)) {
      return;
    }
    
    const categories = store.getCategories().filter(cat => cat !== categoryName);
    store.setCategories(categories);
    
    // Refresh all category selectors and render
    refreshCategorySelectors();
    renderCategories();
  }

  function renderCategories() {
    const categories = store.getCategories();
    const tbody = select('#categories-table tbody');
    const todoList = store.getTodoList();
    
    tbody.innerHTML = categories.map(category => {
      const usageCount = todoList.filter(todo => todo.category === category).length;
      const isDefault = ['Standard', 'Event', 'Union'].includes(category);
      
      return `
        <tr>
          <td>${category}${isDefault ? ' <span class="chip">Default</span>' : ''}</td>
          <td>${usageCount}</td>
          <td class="actions">
            ${!isDefault ? `<button class="btn small danger" onclick="deleteCategory('${category}')">Delete</button>` : ''}
          </td>
        </tr>
      `;
    }).join('');

    // Set up category management collapsible after rendering
    setupCategoryCollapsible();
  }

  function setupCategoryCollapsible() {
    const categoryHeader = select('#todo .inv-header');
    if (!categoryHeader) return;
    
    // Remove any existing event listeners to prevent duplicates
    const newHeader = categoryHeader.cloneNode(true);
    categoryHeader.parentNode.replaceChild(newHeader, categoryHeader);
    
    // Restore collapsed state from localStorage
    const isCollapsed = localStorage.getItem('mt_todo_categories_collapsed') === '1';
    if (isCollapsed) {
      newHeader.closest('.card').classList.add('collapsed');
    }
    
    // Add click event listener
    newHeader.addEventListener('click', () => {
      const card = newHeader.closest('.card');
      card.classList.toggle('collapsed');
      
      // Save collapsed state to localStorage
      localStorage.setItem('mt_todo_categories_collapsed', card.classList.contains('collapsed') ? '1' : '0');
    });
  }

  function addTodoRewardRow() {
    const container = byId('todo-rewards');
    const newRow = document.createElement('div');
    newRow.className = 'reward-row';
    
    const resources = store.getResources();
    
    // Create the basic structure
    newRow.innerHTML = `
      <select class="reward-resource" required>
        <option value="">Select Resource</option>
      </select>
      <input type="number" class="reward-quantity" min="1" step="1" placeholder="Qty" required />
      <button type="button" class="btn remove-reward" aria-label="Remove reward">✕</button>
    `;
    
    // Populate the select with grouped resources
    const select = newRow.querySelector('.reward-resource');
    
    // Group resources by category
    const groups = {};
    resources.forEach(resource => {
      const cat = (resource.category && String(resource.category).trim()) || 'Uncategorized';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(resource);
    });
    
    // Sort categories alphabetically
    const categoryNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
    
    // Add optgroups for each category
    categoryNames.forEach(category => {
      const optgroup = document.createElement('optgroup');
      optgroup.label = category;
      
      // Sort resources within each category by quality and name
      const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
      const sortedResources = groups[category].sort((a, b) => {
        const qa = qualityOrder[a.quality] ?? 99;
        const qb = qualityOrder[b.quality] ?? 99;
        if (qa !== qb) return qa - qb;
        return a.name.localeCompare(b.name);
      });
      
      sortedResources.forEach(resource => {
        const option = document.createElement('option');
        option.value = resource.id;
        option.textContent = `${resource.name} (${resource.quality})`;
        optgroup.appendChild(option);
      });
      
      select.appendChild(optgroup);
    });
    
    // Add remove functionality
    newRow.querySelector('.remove-reward').addEventListener('click', () => {
      if (container.children.length > 1) {
        container.removeChild(newRow);
      }
    });
    
    container.appendChild(newRow);
  }

  function saveTodoFromForm() {
    const name = byId('todo-name').value.trim();
    const category = byId('todo-category').value;
    const frequency = byId('todo-frequency').value;
    
    // Collect rewards
    const rewardRows = selectAll('.reward-row');
    const rewards = [];
    
    for (const row of rewardRows) {
      const resourceId = row.querySelector('.reward-resource').value;
      const quantity = parseInt(row.querySelector('.reward-quantity').value);
      
      if (resourceId && quantity > 0) {
        rewards.push({ resourceId, quantity });
      }
    }
    
    if (rewards.length === 0) {
      alert('Please add at least one reward');
      return;
    }
    
    const todoItem = {
      id: generateId('todo'),
      name,
      category,
      frequency,
      rewards,
      complete: false,
      createdAt: new Date().toISOString()
    };
    
    const currentList = store.getTodoList();
    store.setTodoList([...currentList, todoItem]);
    
    // Reset form
    byId('todo-form').reset();
    
    // Clear all reward rows and reset to just one empty row
    const container = byId('todo-rewards');
    container.innerHTML = '';
    
    // Add one fresh reward row
    const newRow = document.createElement('div');
    newRow.className = 'reward-row';
    
    const resources = store.getResources();
    
    // Create the basic structure
    newRow.innerHTML = `
      <select class="reward-resource" required>
        <option value="">Select Resource</option>
      </select>
      <input type="number" class="reward-quantity" min="1" step="1" placeholder="Qty" required />
      <button type="button" class="btn remove-reward" aria-label="Remove reward">✕</button>
    `;
    
    // Populate the select with grouped resources
    const select = newRow.querySelector('.reward-resource');
    
    // Group resources by category
    const groups = {};
    resources.forEach(resource => {
      const cat = (resource.category && String(resource.category).trim()) || 'Uncategorized';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(resource);
    });
    
    // Sort categories alphabetically
    const categoryNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
    
    // Add optgroups for each category
    categoryNames.forEach(category => {
      const optgroup = document.createElement('optgroup');
      optgroup.label = category;
      
      // Sort resources within each category by quality and name
      const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
      const sortedResources = groups[category].sort((a, b) => {
        const qa = qualityOrder[a.quality] ?? 99;
        const qb = qualityOrder[b.quality] ?? 99;
        if (qa !== qb) return qa - qb;
        return a.name.localeCompare(b.name);
      });
      
      sortedResources.forEach(resource => {
        const option = document.createElement('option');
        option.value = resource.id;
        option.textContent = `${resource.name} (${resource.quality})`;
        optgroup.appendChild(option);
      });
      
      select.appendChild(optgroup);
    });
    
    // Add remove functionality
    newRow.querySelector('.remove-reward').addEventListener('click', () => {
      if (container.children.length > 1) {
        container.removeChild(newRow);
      }
    });
    
    container.appendChild(newRow);
    
    // Re-render
    renderTodoList();
  }

  function renderTodoList() {
    let todoList = store.getTodoList();
    const tbody = select('#todo-table tbody');
    const emptyState = byId('todo-empty');
    
    if (todoList.length === 0) {
      tbody.innerHTML = '';
      emptyState.hidden = false;
      // Update hidden count to show 0
      updateHiddenCount(0, 0);
      return;
    }

    // Apply filters
    const frequencyFilter = byId('todo-filter-frequency').value;
    const categoryFilter = byId('todo-filter-category').value;
    const rewardTypeFilter = byId('todo-filter-reward-type').value;
    const hideCompleted = byId('todo-hide-completed').checked;

    // Count items before hiding completed
    const totalItems = todoList.length;
    let completedItems = 0;

    todoList = todoList.filter(todo => {
      // Frequency filter
      if (frequencyFilter && todo.frequency !== frequencyFilter) return false;
      
      // Category filter
      if (categoryFilter && todo.category !== categoryFilter) return false;
      
      // Reward type filter
      if (rewardTypeFilter) {
        const resources = store.getResources();
        const hasMatchingReward = todo.rewards.some(reward => {
          const resource = resources.find(r => r.id === reward.resourceId);
          return resource && resource.category === rewardTypeFilter;
        });
        if (!hasMatchingReward) return false;
      }
      
      // Count completed items before filtering them out
      if (todo.complete) {
        completedItems++;
      }
      
      // Hide completed filter
      if (hideCompleted && todo.complete) return false;
      
      return true;
    });

    // Apply sorting
    const sortOrder = byId('todo-sort-frequency').value;
    const frequencyOrder = { Daily: 0, Weekly: 1, Monthly: 2, Seasonal: 3 };
    
    todoList.sort((a, b) => {
      const aOrder = frequencyOrder[a.frequency] ?? 99;
      const bOrder = frequencyOrder[b.frequency] ?? 99;
      
      if (sortOrder === 'asc') {
        return aOrder - bOrder;
      } else {
        return bOrder - aOrder;
      }
    });

    if (todoList.length === 0) {
      tbody.innerHTML = '';
      emptyState.hidden = false;
      // Update hidden count
      updateHiddenCount(completedItems, totalItems);
      return;
    }
    
    emptyState.hidden = true;
    
    // Update hidden count
    updateHiddenCount(completedItems, totalItems);
    
    tbody.innerHTML = todoList.map(todo => {
      const resources = store.getResources();
      const resourceMap = new Map(resources.map(r => [r.id, r]));
      
      const rewardsHtml = todo.rewards.map(reward => {
        const resource = resourceMap.get(reward.resourceId);
        if (!resource) return '';
        return `<span class="todo-reward-tag">${resource.name} ×${reward.quantity}</span>`;
      }).join('');
      
      return `
        <tr>
          <td>${todo.name}</td>
          <td><span class="chip type-${todo.category.toLowerCase()}">${todo.category}</span></td>
          <td><span class="chip">${todo.frequency}</span></td>
          <td><div class="todo-rewards">${rewardsHtml}</div></td>
          <td>
            <div class="todo-status">
              <input type="checkbox" id="todo-${todo.id}" ${todo.complete ? 'checked' : ''} />
              <label for="todo-${todo.id}">${todo.complete ? 'Complete' : 'Pending'}</label>
            </div>
          </td>
          <td class="actions">
            <button class="btn small" onclick="editTodoItem('${todo.id}')">Edit</button>
            <button class="btn small danger" onclick="deleteTodoItem('${todo.id}')">Delete</button>
          </td>
        </tr>
      `;
    }).join('');
    
    // Add event listeners for checkboxes
    todoList.forEach(todo => {
      const checkbox = byId(`todo-${todo.id}`);
      if (checkbox) {
        checkbox.addEventListener('change', (e) => {
          updateTodoStatus(todo.id, e.target.checked);
        });
      }
    });
  }

  function updateHiddenCount(completedItems, totalItems) {
    const hiddenCountEl = byId('todo-hidden-count');
    if (!hiddenCountEl) return;
    
    // Check if the hide completed checkbox is actually checked
    const hideCompleted = byId('todo-hide-completed').checked;
    
    // Only show count if we're actually hiding completed items
    if (!hideCompleted || completedItems === 0) {
      hiddenCountEl.textContent = '';
      return;
    }
    
    // Show count of hidden items
    hiddenCountEl.textContent = `(${completedItems} hidden)`;
    
    // Add tooltip with more details
    hiddenCountEl.title = `${completedItems} completed items hidden out of ${totalItems} total items`;
  }

  function updateTodoStatus(todoId, isComplete) {
    const list = store.getTodoList().map(x => x.id === todoId ? { ...x, complete: !!isComplete } : x);
    store.setTodoList(list);
    renderTodoList();
  }

  function deleteTodoItem(todoId) {
    if (confirm('Are you sure you want to delete this to-do item?')) {
      const list = store.getTodoList().filter(x => x.id !== todoId);
      store.setTodoList(list);
      refreshTodoResourceSelectors();
      renderTodoList();
    }
  }

  // Make deleteTodoItem globally accessible
  window.deleteTodoItem = deleteTodoItem;
  window.editTodoItem = editTodoItem;
  window.deleteCategory = deleteCategory;

  // Modal toggle function
  function toggleTodoModal(show) {
    const modal = byId('todo-modal');
    if (show) {
      modal.classList.add('show');
      modal.setAttribute('aria-hidden', 'false');
    } else {
      modal.classList.remove('show');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  // Edit to-do item function
  function editTodoItem(todoId) {
    const todoList = store.getTodoList();
    const todo = todoList.find(t => t.id === todoId);
    if (!todo) return;

    // Clear the edit form completely first
    byId('todo-edit-form').reset();
    
    // Populate the edit form
    byId('todo-edit-id').value = todo.id;
    byId('todo-edit-name').value = todo.name;
    byId('todo-edit-category').value = todo.category;
    byId('todo-edit-frequency').value = todo.frequency;

    // Clear and populate rewards
    const rewardsContainer = byId('todo-edit-rewards');
    rewardsContainer.innerHTML = '';
    
    // Ensure we have at least one reward row
    if (todo.rewards.length === 0) {
      // Add a default empty row if no rewards exist
      addEditRewardRow();
    } else {
      // Populate with existing rewards
      todo.rewards.forEach((reward, index) => {
        const rewardRow = document.createElement('div');
        rewardRow.className = 'reward-row';
        
        const resources = store.getResources();
        
        // Group resources by category
        const groups = {};
        resources.forEach(resource => {
          const cat = (resource.category && String(resource.category).trim()) || 'Uncategorized';
          if (!groups[cat]) groups[cat] = [];
          groups[cat].push(resource);
        });
        
        // Sort categories alphabetically
        const categoryNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
        
        rewardRow.innerHTML = `
          <select class="reward-resource" required>
            <option value="">Select Resource</option>
          </select>
          <input type="number" class="reward-quantity" min="1" step="1" placeholder="Qty" required value="${reward.quantity}" />
          <button type="button" class="btn remove-reward" aria-label="Remove reward">✕</button>
        `;
        
        // Populate the select with grouped resources
        const select = rewardRow.querySelector('.reward-resource');
        
        categoryNames.forEach(category => {
          const optgroup = document.createElement('optgroup');
          optgroup.label = category;
          
          // Sort resources within each category by quality and name
          const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
          const sortedResources = groups[category].sort((a, b) => {
            const qa = qualityOrder[a.quality] ?? 99;
            const qb = qualityOrder[b.quality] ?? 99;
            if (qa !== qb) return qa - qb;
            return a.name.localeCompare(b.name);
          });
          
          sortedResources.forEach(resource => {
            const option = document.createElement('option');
            option.value = resource.id;
            option.textContent = `${resource.name} (${resource.quality})`;
            if (resource.id === reward.resourceId) {
              option.selected = true;
            }
            optgroup.appendChild(option);
          });
          
          select.appendChild(optgroup);
        });
        
        // Add remove functionality
        rewardRow.querySelector('.remove-reward').addEventListener('click', () => {
          if (rewardsContainer.children.length > 1) {
            rewardsContainer.removeChild(rewardRow);
          }
        });
        
        rewardsContainer.appendChild(rewardRow);
      });
    }

    // Show the modal
    toggleTodoModal(true);
  }

  // Save edited to-do item
  function saveEditedTodo() {
    const id = byId('todo-edit-id').value;
    const name = byId('todo-edit-name').value.trim();
    const category = byId('todo-edit-category').value;
    const frequency = byId('todo-edit-frequency').value;
    
    // Collect rewards
    const rewardRows = selectAll('#todo-edit-rewards .reward-row');
    const rewards = [];
    
    for (const row of rewardRows) {
      const resourceId = row.querySelector('.reward-resource').value;
      const quantity = parseInt(row.querySelector('.reward-quantity').value);
      
      if (resourceId && quantity > 0) {
        rewards.push({ resourceId, quantity });
      }
    }
    
    if (rewards.length === 0) {
      alert('Please add at least one reward');
      return;
    }
    
    // Update the to-do item
    const todoList = store.getTodoList();
    const updatedList = todoList.map(todo => {
      if (todo.id === id) {
        return {
          ...todo,
          name,
          category,
          frequency,
          rewards
        };
      }
      return todo;
    });
    
    store.setTodoList(updatedList);
    
    // Close modal and re-render
    toggleTodoModal(false);
    
    // Clear the edit form to prevent data leakage
    byId('todo-edit-form').reset();
    byId('todo-edit-rewards').innerHTML = '';
    
    renderTodoList();
  }

  // Add reward row to edit modal
  function addEditRewardRow() {
    const container = byId('todo-edit-rewards');
    const newRow = document.createElement('div');
    newRow.className = 'reward-row';
    
    const resources = store.getResources();
    
    // Create the basic structure
    newRow.innerHTML = `
      <select class="reward-resource" required>
        <option value="">Select Resource</option>
      </select>
      <input type="number" class="reward-quantity" min="1" step="1" placeholder="Qty" required />
      <button type="button" class="btn remove-reward" aria-label="Remove reward">✕</button>
    `;
    
    // Populate the select with grouped resources
    const select = newRow.querySelector('.reward-resource');
    
    // Group resources by category
    const groups = {};
    resources.forEach(resource => {
      const cat = (resource.category && String(resource.category).trim()) || 'Uncategorized';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(resource);
    });
    
    // Sort categories alphabetically
    const categoryNames = Object.keys(groups).sort((a, b) => a.localeCompare(b));
    
    // Add optgroups for each category
    categoryNames.forEach(category => {
      const optgroup = document.createElement('optgroup');
      optgroup.label = category;
      
      // Sort resources within each category by quality and name
      const qualityOrder = { Blue: 0, Purple: 1, Orange: 2, Red: 3 };
      const sortedResources = groups[category].sort((a, b) => {
        const qa = qualityOrder[a.quality] ?? 99;
        const qb = qualityOrder[b.quality] ?? 99;
        if (qa !== qb) return qa - qb;
        return a.name.localeCompare(b.name);
      });
      
      sortedResources.forEach(resource => {
        const option = document.createElement('option');
        option.value = resource.id;
        option.textContent = `${resource.name} (${resource.quality})`;
        optgroup.appendChild(option);
      });
      
      select.appendChild(optgroup);
    });
    
    // Add remove functionality
    newRow.querySelector('.remove-reward').addEventListener('click', () => {
      if (container.children.length > 1) {
        container.removeChild(newRow);
      }
    });
    
    container.appendChild(newRow);
  }

  async function init() {
    setupTabs();
    setupDataUtilities();
    await trySeedFromFile();
    await ensureStarterTemplates();
    // Templates wiring
    byId('template-add-line').addEventListener('click', (e) => {
      e.preventDefault();
      addTemplateLineRow();
    });
    byId('template-form').addEventListener('submit', (e) => {
      e.preventDefault();
      saveTemplateFromForm();
    });
    // Resource modal wiring
    selectAll('#resource-modal [data-close]').forEach((el) => el.addEventListener('click', () => toggleResourceModal(false)));
    byId('resource-edit-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = byId('resource-edit-id').value;
      const name = byId('resource-edit-name').value.trim();
      const category = (byId('resource-edit-category').value || '').trim() || null;
      const quality = normalizeQuality(byId('resource-edit-quality').value);
      const defaultQty = clampOrNull(byId('resource-edit-default').value, 0, Number.MAX_SAFE_INTEGER);
      const updated = store.getResources().map((r) => r.id === id ? { ...r, name: name || r.name, category, quality, defaultQty } : r);
      store.setResources(updated);
      toggleResourceModal(false);
      renderResources();
      renderInventory();
      renderAssignments();
      renderDashboard();
      refreshAssignmentSelectors();
      refreshTodoResourceSelectors();
      refreshTodoRewardTypeFilter();
      refreshCategorySelectors();
    });
    // Assignments hide-completed toggle
    const hideCompletedEl = byId('assignments-hide-completed');
    if (hideCompletedEl) {
      hideCompletedEl.checked = localStorage.getItem('mt_hide_completed') === '1';
      hideCompletedEl.addEventListener('change', (e) => {
        localStorage.setItem('mt_hide_completed', e.target.checked ? '1' : '0');
        renderAssignments();
      });
    }
    // Character modal wiring
    selectAll('#character-modal [data-close]').forEach((el) => el.addEventListener('click', () => toggleCharacterModal(false)));
    byId('character-edit-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = byId('character-edit-id').value;
      const name = byId('character-edit-name').value.trim();
      const rarity = normalizeRarity(byId('character-edit-rarity').value);
      const type = normalizeType(byId('character-edit-type').value);
      const level = clampOrNull(byId('character-edit-level').value, 1, 50);
      const stars = clampOrNull(byId('character-edit-stars').value, 2, 6);
      const dupes = clampOrNull(byId('character-edit-dupes').value, 0, 5);
      const clearImage = byId('character-edit-clear-image').checked;
      const imageFile = byId('character-edit-image').files?.[0];

      let imageDataUrl = null;
      if (imageFile) {
        try { imageDataUrl = await readFileAsDataUrl(imageFile); } catch (_) {}
      }

      const updated = store.getCharacters().map((c) => {
        if (c.id !== id) return c;
        return {
          ...c,
          name: name || c.name,
          rarity,
          type,
          level: level ?? null,
          stars: stars ?? null,
          dupes: dupes ?? null,
          imageDataUrl: clearImage ? null : (imageDataUrl ?? c.imageDataUrl ?? null)
        };
      });
      store.setCharacters(updated);
      toggleCharacterModal(false);
      renderCharacters();
      refreshAssignmentSelectors();
    });
    // Character filters
    const raritySel = byId('character-filter-rarity');
    const typeSel = byId('character-filter-type');
    const clearBtn = byId('character-filter-clear');
    if (raritySel) raritySel.addEventListener('change', renderCharacters);
    if (typeSel) typeSel.addEventListener('change', renderCharacters);
    if (clearBtn) clearBtn.addEventListener('click', (e) => { e.preventDefault(); raritySel.value = ''; typeSel.value = ''; renderCharacters(); });
    byId('character-form').addEventListener('submit', (e) => {
      onCharacterSubmit(e).catch((err) => alert(err?.message || err));
    });
    byId('resource-form').addEventListener('submit', onResourceSubmit);
    byId('inventory-form').addEventListener('submit', onInventorySubmit);
    byId('assignment-form').addEventListener('submit', onAssignmentSubmit);
    
    // To-Do List setup
    setupTodoList();
    
    // To-Do Edit Modal wiring
    selectAll('#todo-modal [data-close]').forEach((el) => el.addEventListener('click', () => toggleTodoModal(false)));
    // Also close modal when clicking backdrop
    byId('todo-modal').querySelector('.modal-backdrop').addEventListener('click', () => toggleTodoModal(false));
    byId('todo-edit-form').addEventListener('submit', (e) => {
      e.preventDefault();
      saveEditedTodo();
    });
    byId('add-edit-reward').addEventListener('click', (e) => {
      e.preventDefault();
      addEditRewardRow();
    });
    
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', () => { init(); });
})();


