/**
 * 拖拽排序模块
 * 使用 HTML5 Drag & Drop API 实现文件列表项的拖拽排序
 */

(function () {
  'use strict';

  let dragSrcEl = null;

  /**
   * 初始化列表排序功能
   * @param {HTMLElement} listEl - 列表容器元素 (<ul>)
   * @param {function(number[]):void} onReorder - 排序变化回调，传入新的顺序索引数组
   */
  function initSortable(listEl, onReorder) {
    if (!listEl) return;

    // 防止重复绑定：如果已初始化过，直接返回
    if (listEl._sortableInitialized) return;
    listEl._sortableInitialized = true;

    listEl.addEventListener('dragstart', (e) => {
      const item = e.target.closest('.file-item');
      if (!item) return;

      dragSrcEl = item;
      item.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      // Firefox 需要设置 data 才能触发 drag 事件
      e.dataTransfer.setData('text/plain', '');
    });

    listEl.addEventListener('dragend', (e) => {
      const item = e.target.closest('.file-item');
      if (item) item.classList.remove('dragging');

      // 清除所有 drag-over 标记
      listEl.querySelectorAll('.file-item').forEach((el) => {
        el.classList.remove('drag-over');
      });

      // 通知新的顺序
      if (onReorder) {
        const newOrder = getItemsOrder(listEl);
        onReorder(newOrder);
      }
    });

    listEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';

      const target = e.target.closest('.file-item');
      if (!target || target === dragSrcEl) return;

      // 清除所有 drag-over 标记
      listEl.querySelectorAll('.file-item').forEach((el) => {
        el.classList.remove('drag-over');
      });

      // 判断拖拽方向
      const rect = target.getBoundingClientRect();
      const midpoint = rect.top + rect.height / 2;

      if (e.clientY < midpoint) {
        // 在目标上方
        target.classList.add('drag-over');
        listEl.insertBefore(dragSrcEl, target);
      } else {
        // 在目标下方
        target.classList.add('drag-over');
        listEl.insertBefore(dragSrcEl, target.nextSibling);
      }
    });

    listEl.addEventListener('drop', (e) => {
      e.preventDefault();
      listEl.querySelectorAll('.file-item').forEach((el) => {
        el.classList.remove('drag-over');
      });
    });
  }

  /**
   * 获取列表中各项的数据索引顺序
   * @param {HTMLElement} listEl
   * @returns {number[]} 数据索引数组
   */
  function getItemsOrder(listEl) {
    const items = listEl.querySelectorAll('.file-item');
    const order = [];
    items.forEach((item) => {
      const idx = parseInt(item.getAttribute('data-index'), 10);
      if (!isNaN(idx)) order.push(idx);
    });
    return order;
  }

  /**
   * 重新编号列表项
   * @param {HTMLElement} listEl
   */
  function renumberItems(listEl) {
    const items = listEl.querySelectorAll('.file-item');
    items.forEach((item, i) => {
      // 更新序号文本
      const numEl = item.querySelector('.col-num');
      if (numEl) numEl.textContent = i + 1;
      // 同步更新 li 和删除按钮的 data-index，防止删错文件
      item.setAttribute('data-index', i);
      const btn = item.querySelector('.btn-remove');
      if (btn) btn.setAttribute('data-index', i);
    });
  }

  // 暴露到全局
  if (typeof window !== 'undefined') {
window.VideoUtil = window.VideoUtil || {};
window.VideoUtil.initSortable = initSortable;
window.VideoUtil.renumberItems = renumberItems;
  }
})();
