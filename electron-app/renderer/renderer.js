'use strict';

const wxidInput = document.getElementById('wxid');
const inputDirInput = document.getElementById('input-dir');
const resDirInput = document.getElementById('res-dir');
const btnPickInput = document.getElementById('btn-pick-input');
const btnPickRes = document.getElementById('btn-pick-res');
const btnStart = document.getElementById('btn-start');
const btnClearLog = document.getElementById('btn-clear-log');
const btnShowInFinder = document.getElementById('btn-show-in-finder');
const logSection = document.getElementById('log-section');
const logOutput = document.getElementById('log-output');
const resultSection = document.getElementById('result-section');
const resultMessage = document.getElementById('result-message');

let lastResDir = null;

// Restore saved wxid
const savedWxid = localStorage.getItem('wxid');
if (savedWxid) wxidInput.value = savedWxid;
updateStartButton();

function updateStartButton() {
  btnStart.disabled = !(wxidInput.value.trim() && inputDirInput.value && resDirInput.value);
}

// Save wxid on change
wxidInput.addEventListener('input', () => {
  localStorage.setItem('wxid', wxidInput.value.trim());
  updateStartButton();
});

btnPickInput.addEventListener('click', async () => {
  const dir = await window.wxapi.openDirectoryDialog();
  if (dir) {
    inputDirInput.value = dir;
    // Default res dir to sibling "res" folder if not yet set
    if (!resDirInput.value) {
      const parts = dir.split(/[\\/]/);
      parts[parts.length - 1] = 'res';
      resDirInput.value = parts.join('/');
    }
    updateStartButton();
  }
});

btnPickRes.addEventListener('click', async () => {
  const dir = await window.wxapi.openDirectoryDialog();
  if (dir) {
    resDirInput.value = dir;
    updateStartButton();
  }
});

function appendLog(msg) {
  const div = document.createElement('div');
  div.textContent = msg;
  logOutput.appendChild(div);
  logOutput.scrollTop = logOutput.scrollHeight;
}

btnClearLog.addEventListener('click', () => {
  logOutput.innerHTML = '';
});

btnStart.addEventListener('click', async () => {
  const wxid = wxidInput.value.trim();
  const inputDir = inputDirInput.value;
  const resDir = resDirInput.value;

  // Reset UI
  window.wxapi.clearListeners();
  logOutput.innerHTML = '';
  logSection.classList.remove('hidden');
  resultSection.classList.add('hidden');
  btnStart.disabled = true;
  btnStart.textContent = '处理中...';
  lastResDir = resDir;

  window.wxapi.onLog(appendLog);
  window.wxapi.onNeedMainDir(async ({ subpkgNames }) => {
    appendLog(`\n检测到子包：${subpkgNames.join(', ')}`);
    appendLog('请选择主包解包后的目录（包含 app-service.js 的目录）...');
    const dir = await window.wxapi.openDirectoryDialog();
    window.wxapi.replyMainDir(dir || null);
  });
  window.wxapi.onDone((result) => {
    btnStart.disabled = false;
    btnStart.textContent = '开始解密解包';
    resultSection.classList.remove('hidden');

    if (result.success) {
      const { processed, skipped } = result.result;
      let msg = `完成！成功处理 ${processed.length} 个文件。`;
      if (skipped.length > 0) msg += ` 跳过 ${skipped.length} 个（子包或失败）。`;
      resultMessage.textContent = msg;
      resultMessage.className = 'success';
    } else {
      resultMessage.textContent = `错误：${result.error}`;
      resultMessage.className = 'error';
    }
  });

  window.wxapi.startPipeline({ wxid, inputDir, resDir });
});

btnShowInFinder.addEventListener('click', () => {
  if (lastResDir) window.wxapi.showInFinder(lastResDir);
});
