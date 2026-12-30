// Tank Battle (2001 NTUT Computer Graph C++ Project) — 原生 HTML5 Canvas 1:1 移植引擎
// 內部物理座標忠實保留原版 OpenGL 2D 座標系（原點左下角、Y 軸向上），僅於繪製層換算至 Canvas 座標
(function (global) {
  'use strict';

  // 與 DATA_DECLARATION.H 完全一致之常數
  const BOARD_WIDTH = 16;
  const BOARD_HEIGHT = 16;
  const TILE_WIDTH = 32;
  const TILE_HEIGHT = 32;
  const CANVAS_WIDTH = BOARD_WIDTH * TILE_WIDTH;   // 512
  const CANVAS_HEIGHT = BOARD_HEIGHT * TILE_HEIGHT; // 512
  // 業界標準 Fix Your Timestep：
  // 物理邏輯以固定 60 Hz 整數步進（2px 整除 32px，零浮點漂移卡牆），
  // 渲染層以 alpha 線性內插（Lerp）對齊任意 60Hz / 120Hz / 144Hz 螢幕更新率
  const FIXED_DT = 1 / 60;
  const MAX_FRAME_DT = 0.05;
  const SUBSTEPS_PER_ORIG_TICK = 2; // 每 2 個 60Hz 物理步 = 原版 1 個 30Hz 邏輯週期
  const TURN_BUFFER_MS = 120;       // 轉向輸入緩衝時間（毫秒）
  const SNAP_INSTANT_PX = 8;        // 垂直轉向即時吸附格線容差（px）
  const SNAP_SLIDE_PX = 16;         // 單鍵轉角滑入對齊容差（半車身 16px）

  const NORTH = 0;
  const EAST = 1;
  const SOUTH = 2;
  const WEST = 3;

  const KEY_ACTION = {
    UP: 'UP',
    DOWN: 'DOWN',
    LEFT: 'LEFT',
    RIGHT: 'RIGHT',
    SHOOT: 'SHOOT',
    BONUS: 'BONUS'
  };

  const IMAGE_MANIFEST = {
    ptUp: 'assets/img/ptup.png',
    ptRight: 'assets/img/ptright.png',
    ptDown: 'assets/img/ptdown.png',
    ptLeft: 'assets/img/ptleft.png',
    etUp: 'assets/img/etup.png',
    etRight: 'assets/img/etright.png',
    etDown: 'assets/img/etdown.png',
    etLeft: 'assets/img/etleft.png',
    wall: 'assets/img/wall.png',
    floor: 'assets/img/floor.png',
    bullet: 'assets/img/bullet.png',
    die1: 'assets/img/die1.png',
    die2: 'assets/img/die2.png',
    gameover: 'assets/img/gameover.png',
    stageclear: 'assets/img/stageclear.png',
    stage1start: 'assets/img/stage1start.png',
    stage2start: 'assets/img/stage2start.png',
    stage3start: 'assets/img/stage3start.png'
  };

  function randInt(max) {
    return Math.floor(Math.random() * max);
  }

  function loadAllImages() {
    const keys = Object.keys(IMAGE_MANIFEST);
    const images = {};
    const tasks = keys.map((key) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        images[key] = img;
        resolve();
      };
      img.onerror = () => reject(new Error(`圖片載入失敗：${IMAGE_MANIFEST[key]}`));
      img.src = IMAGE_MANIFEST[key];
    }));
    return Promise.all(tasks).then(() => images);
  }

  // ---------------------------------------------------------
  // Sprite（對應 SPRITE.H / SPRITE.CPP）
  // ---------------------------------------------------------
  class Sprite {
    constructor() {
      this.pos_x = 0;
      this.pos_y = 0;
      this.prev_x = 0;
      this.prev_y = 0;
      this.speed = 4;
      this.direction = randInt(4);
    }

    syncPrevPosition() {
      this.prev_x = this.pos_x;
      this.prev_y = this.pos_y;
    }

    getRenderX(alpha) {
      if (Math.abs(this.pos_x - this.prev_x) > TILE_WIDTH) return this.pos_x;
      return this.prev_x + (this.pos_x - this.prev_x) * alpha;
    }

    getRenderY(alpha) {
      if (Math.abs(this.pos_y - this.prev_y) > TILE_HEIGHT) return this.pos_y;
      return this.prev_y + (this.pos_y - this.prev_y) * alpha;
    }

    getPosX() { return this.pos_x; }
    getPosY() { return this.pos_y; }
    getSpeed() { return this.speed; }
    getDirection() { return this.direction; }
    setDirection(dir) { this.direction = dir; }
    setOtherDirection() {}

    moveDown(step = this.speed) {
      this.direction = SOUTH;
      this.pos_y -= step;
      if (this.pos_y < 0) {
        this.direction = randInt(4);
        this.pos_y = 0;
      }
    }

    moveLeft(step = this.speed) {
      this.direction = WEST;
      this.pos_x -= step;
      if (this.pos_x < 0) {
        this.direction = randInt(4);
        this.pos_x = 0;
      }
    }

    moveRight(step = this.speed) {
      this.direction = EAST;
      this.pos_x += step;
      if (this.pos_x + TILE_WIDTH > CANVAS_WIDTH) {
        this.direction = randInt(4);
        this.pos_x = CANVAS_WIDTH - TILE_WIDTH;
      }
    }

    moveUp(step = this.speed) {
      this.direction = NORTH;
      this.pos_y += step;
      if (this.pos_y + TILE_HEIGHT > CANVAS_HEIGHT) {
        this.direction = randInt(4);
        this.pos_y = CANVAS_HEIGHT - TILE_HEIGHT;
      }
    }

    collide(other) {
      const selfX = this.getPosX();
      const selfY = this.getPosY();
      const otherX = other.getPosX();
      const otherY = other.getPosY();

      const distanceX = selfX >= otherX
        ? selfX - (otherX + TILE_WIDTH)
        : otherX - (selfX + TILE_WIDTH);
      const distanceY = selfY >= otherY
        ? selfY - (otherY + TILE_HEIGHT)
        : otherY - (selfY + TILE_HEIGHT);

      return distanceX < 0 && distanceY < 0;
    }
  }

  // ---------------------------------------------------------
  // Wall（對應 WALL.H / WALL.CPP）
  // ---------------------------------------------------------
  class Wall extends Sprite {
    constructor(x, y) {
      super();
      this.pos_x = x;
      this.pos_y = y;
    }

    display(drawFn, images) {
      drawFn(images.wall, this.pos_x, this.pos_y);
    }
  }

  // ---------------------------------------------------------
  // Bullet（對應 BULLET.H / BULLET.CPP）
  // ---------------------------------------------------------
  class Bullet extends Sprite {
    constructor(speed) {
      super();
      this.speed = speed;
      this.visible = false;
      this.pos_x = -3;
      this.pos_y = -3;
    }

    display(drawFn, images, alpha = 1) {
      drawFn(images.bullet, this.getRenderX(alpha), this.getRenderY(alpha));
    }

    setData(x, y, dir) {
      this.visible = true;
      this.direction = dir;
      switch (dir) {
        case NORTH:
          this.pos_x = x + TILE_WIDTH / 2 - 1;
          this.pos_y = y + TILE_HEIGHT;
          break;
        case EAST:
          this.pos_x = x + TILE_WIDTH;
          this.pos_y = y + TILE_HEIGHT / 2 - 1;
          break;
        case SOUTH:
          this.pos_x = x + TILE_WIDTH / 2 - 1;
          this.pos_y = y - 2;
          break;
        case WEST:
          this.pos_x = x - 2;
          this.pos_y = y + TILE_HEIGHT / 2 - 1;
          break;
      }
      this.syncPrevPosition();
    }

    setNotVisible() {
      this.pos_x = -3;
      this.pos_y = -3;
      this.syncPrevPosition();
      this.visible = false;
    }

    goAhead(step = this.speed) {
      if (!this.visible) return;
      switch (this.direction) {
        case NORTH:
          this.pos_y += step;
          if (this.pos_y > CANVAS_HEIGHT - 2) this.setNotVisible();
          break;
        case EAST:
          this.pos_x += step;
          if (this.pos_x > CANVAS_WIDTH - 2) this.setNotVisible();
          break;
        case SOUTH:
          this.pos_y -= step;
          if (this.pos_y < 0) this.setNotVisible();
          break;
        case WEST:
          this.pos_x -= step;
          if (this.pos_x < 0) this.setNotVisible();
          break;
      }
    }

    isVisible() {
      return this.visible;
    }

    // 對應 Bullet::collide(Sprite*) — 子彈 3x3，目標 TILE_WIDTH x TILE_HEIGHT
    collideSprite(sprite) {
      const selfX = this.getPosX();
      const selfY = this.getPosY();
      const otherX = sprite.getPosX();
      const otherY = sprite.getPosY();

      const distanceX = selfX >= otherX
        ? selfX - (otherX + TILE_WIDTH)
        : otherX - (selfX + 3);
      const distanceY = selfY >= otherY
        ? selfY - (otherY + TILE_HEIGHT)
        : otherY - (selfY + 3);

      return distanceX < 0 && distanceY < 0;
    }

    // 對應 Bullet::collide(Bullet*) — 以子彈速度 8 作為對撞判定盒避免穿彈
    collideBullet(otherBullet) {
      const selfX = this.getPosX();
      const selfY = this.getPosY();
      const otherX = otherBullet.getPosX();
      const otherY = otherBullet.getPosY();

      const distanceX = selfX >= otherX
        ? selfX - (otherX + 8)
        : otherX - (selfX + 8);
      const distanceY = selfY >= otherY
        ? selfY - (otherY + 8)
        : otherY - (selfY + 8);

      return distanceX < 0 && distanceY < 0;
    }
  }

  // ---------------------------------------------------------
  // PlayerTank（對應 PLAYERTANK.H / PLAYERTANK.CPP）
  // ---------------------------------------------------------
  class PlayerTank extends Sprite {
    constructor(sound) {
      super();
      this.sound = sound;
      this.speed = 4;
      this.bullet = new Bullet(8);
      this.ifdead = false;
      this.dead_frame_count = 10;
      this.life = 3;
      this.pos_x = 0;
      this.pos_y = TILE_HEIGHT * (BOARD_HEIGHT - 1); // 480（畫面左上角）
      this.syncPrevPosition();
    }

    getIfdead() { return this.ifdead; }
    getBullet() { return this.bullet; }
    getLife() { return this.life; }

    setDead() {
      if (!this.ifdead) {
        this.sound.play('dead');
        this.ifdead = true;
        this.life -= 1;
      } else if (this.life === 0) {
        this.pos_x = -TILE_WIDTH * 2;
        this.pos_y = -TILE_HEIGHT * 2;
        this.syncPrevPosition();
      }
    }

    setDefaultPosition() {
      this.pos_x = 0;
      this.pos_y = TILE_HEIGHT * (BOARD_HEIGHT - 1);
      this.syncPrevPosition();
    }

    reset() {
      if (this.life !== 0) {
        this.sound.play('reminder');
        this.ifdead = false;
        this.dead_frame_count = 10;
        this.syncPrevPosition();
      }
    }

    resetAll() {
      this.life = 3;
      this.ifdead = false;
      this.dead_frame_count = 10;
      this.pos_x = 0;
      this.pos_y = TILE_HEIGHT * (BOARD_HEIGHT - 1);
      this.syncPrevPosition();
      this.direction = randInt(4);
      this.bullet.setNotVisible();
    }

    shoot() {
      if (!this.bullet.isVisible()) {
        this.bullet.setData(this.pos_x, this.pos_y, this.direction);
        this.sound.play('shoot');
      }
    }

    bonus(lifeCount) {
      this.life += lifeCount;
      // 網頁版額外修正：若 Game Over 後按下 F1 加命，讓玩家可立即復活續戰
      if (this.ifdead && this.dead_frame_count === 0 && this.life > 0) {
        this.setDefaultPosition();
        this.reset();
      }
    }

    display(drawFn, images, alpha = 1) {
      const rx = this.getRenderX(alpha);
      const ry = this.getRenderY(alpha);
      if (!this.ifdead) {
        const spriteByDir = [images.ptUp, images.ptRight, images.ptDown, images.ptLeft];
        drawFn(spriteByDir[this.direction] || images.ptUp, rx, ry);
      } else if (this.dead_frame_count > 0) {
        const dieImg = this.dead_frame_count % 2 === 0 ? images.die1 : images.die2;
        drawFn(dieImg, rx, ry);
      }
      if (this.bullet.isVisible()) {
        this.bullet.display(drawFn, images, alpha);
      }
    }

    advanceDeadAnim() {
      if (this.ifdead && this.dead_frame_count > 0) {
        this.dead_frame_count -= 1;
        if (this.dead_frame_count === 0) {
          this.reset();
        }
      }
    }
  }

  // ---------------------------------------------------------
  // EnemyTank（對應 ENEMYTANK.H / ENEMYTANK.CPP）
  // ---------------------------------------------------------
  class EnemyTank extends Sprite {
    constructor(x, y, speed, sound) {
      super();
      this.sound = sound;
      this.speed = speed;
      this.stepAccum = 0; // 整數子像素累計，維持 60Hz 精確整數步進
      this.direction = randInt(4);
      this.pos_x = x;
      this.pos_y = y;
      this.syncPrevPosition();
      this.dead_frame_count = 10;
      this.ifdead = false;
      this.bullet = new Bullet(8);
    }

    consumeIntegerStep() {
      this.stepAccum += this.speed;
      const step = Math.floor(this.stepAccum / SUBSTEPS_PER_ORIG_TICK);
      this.stepAccum %= SUBSTEPS_PER_ORIG_TICK;
      return step;
    }

    getBullet() { return this.bullet; }
    getIfdead() { return this.ifdead; }
    getDeadFrameCount() { return this.dead_frame_count; }

    setOtherDirection() {
      let temp = randInt(4);
      const reverseDir = (this.direction + 2) % 4;
      while (this.direction === temp || reverseDir === temp) {
        temp = randInt(4);
      }
      this.direction = temp;
    }

    setDead() {
      this.ifdead = true;
      this.sound.play('dead');
    }

    shoot() {
      if (!this.bullet.isVisible()) {
        this.bullet.setData(this.pos_x, this.pos_y, this.direction);
      }
    }

    display(drawFn, images, alpha = 1) {
      const rx = this.getRenderX(alpha);
      const ry = this.getRenderY(alpha);
      if (!this.ifdead) {
        const spriteByDir = [images.etUp, images.etRight, images.etDown, images.etLeft];
        drawFn(spriteByDir[this.direction] || images.etUp, rx, ry);
      } else if (this.dead_frame_count !== 0) {
        const dieImg = this.dead_frame_count % 2 === 0 ? images.die1 : images.die2;
        drawFn(dieImg, rx, ry);
      }
      if (this.bullet.isVisible()) {
        this.bullet.display(drawFn, images, alpha);
      }
    }

    advanceDeadAnim() {
      if (!this.ifdead) return;
      if (this.dead_frame_count !== 0) {
        this.dead_frame_count -= 1;
      } else {
        this.pos_x = -(TILE_WIDTH * 2);
        this.pos_y = -(TILE_HEIGHT * 2);
        this.syncPrevPosition();
      }
    }
  }

  // ---------------------------------------------------------
  // Controller（對應 CONTROLLER.H / CONTROLLER.CPP）
  // ---------------------------------------------------------
  class TankBattleController {
    constructor(canvas, sound, maps, onHudUpdate) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.ctx.imageSmoothingEnabled = false;
      this.sound = sound;
      this.maps = maps;
      this.onHudUpdate = onHudUpdate || (() => {});

      this.images = null;
      this.wallObj = [];
      this.enemyObj = [];
      this.bulletObj = [];
      // 1. 按鍵狀態表 + 120ms 轉向緩衝（Turn Buffer）
      this.pressedMoveMap = new Map(); // key: e.code (或 pad:UP), value: KEY_ACTION
      this.turnBufferAction = null;
      this.turnBufferUntil = 0;
      this.pendingShoot = false;
      this.pendingBonusCount = 0;
      this.lastHudSnapshot = '';

      this.enemy_dead_count = 0;
      this.stage_title_count = 60;
      this.stage_flag = 1;
      this.over_clear_key = 90;
      this.gameover_sound_count = 1;
      this.totalKills = 0;
      this.bonusUsedCount = 0;

      this.PT = new PlayerTank(this.sound);

      this.running = false;
      this.paused = false;
      this.started = false;
      this.rafId = null;
      this.lastTime = 0;
      this.physicsAccum = 0;
      this.substepCounter = 0;
    }

    init() {
      return loadAllImages().then((images) => {
        this.images = images;
        this.loadStage(1, false);
        this.render(1);
        this._emitHud();
      });
    }

    startGame() {
      this.sound.unlock();
      if (!this.started) {
        this.started = true;
        this.paused = false;
        this.sound.play('start');
      } else if (this.paused) {
        this.paused = false;
      }
      this._startLoop();
      this._emitHud();
    }

    restartGame(stage = 1) {
      this.sound.unlock();
      this.started = true;
      this.paused = false;
      this.totalKills = 0;
      this.bonusUsedCount = 0;
      this.physicsAccum = 0;
      this.substepCounter = 0;
      this.clearAllInputs();
      this.PT.resetAll();
      this.loadStage(stage, true);
      this.render(1);
      this._startLoop();
      this._emitHud();
    }

    jumpToStage(stage) {
      this.sound.unlock();
      this.started = true;
      this.paused = false;
      this.physicsAccum = 0;
      this.substepCounter = 0;
      this.clearAllInputs();
      if (this.PT.getLife() <= 0) {
        this.PT.resetAll();
      } else {
        this.PT.bullet.setNotVisible();
      }
      this.loadStage(stage, stage === 1);
      this.render(1);
      this._startLoop();
      this._emitHud();
    }

    togglePause() {
      if (!this.started) return false;
      this.paused = !this.paused;
      if (!this.paused) {
        this.lastTime = performance.now();
        this.physicsAccum = 0;
      }
      this._emitHud();
      return this.paused;
    }

    triggerBonusLife() {
      if (!this.started) {
        this.startGame();
      }
      this.PT.bonus(3);
      this.bonusUsedCount += 1;
      this.gameover_sound_count = 1;
      this.sound.play('reminder');
      this._emitHud();
    }

    clearAllInputs() {
      this.pressedMoveMap.clear();
      this.turnBufferAction = null;
      this.turnBufferUntil = 0;
      this.pendingShoot = false;
      this.pendingBonusCount = 0;
    }

    // 事件只更新狀態表與 120ms 轉向緩衝，絕不在事件裡改座標或重繪
    pressMove(code, action, isRepeat = false) {
      if (isRepeat && this.pressedMoveMap.has(code)) {
        return;
      }
      this.pressedMoveMap.delete(code);
      this.pressedMoveMap.set(code, action);
      this.turnBufferAction = action;
      this.turnBufferUntil = performance.now() + TURN_BUFFER_MS;
    }

    releaseMove(code) {
      this.pressedMoveMap.delete(code);
    }

    _getOrderedMoveActions(now) {
      const actions = [];
      const values = Array.from(this.pressedMoveMap.values());
      for (let i = values.length - 1; i >= 0; i -= 1) {
        if (!actions.includes(values[i])) {
          actions.push(values[i]);
        }
      }
      // 120ms 轉向緩衝：快速點按新方向後鬆手，若緩衝期內到達路口仍自動完成轉彎
      if (this.turnBufferAction && now <= this.turnBufferUntil && !actions.includes(this.turnBufferAction)) {
        actions.unshift(this.turnBufferAction);
      } else if (now > this.turnBufferUntil) {
        this.turnBufferAction = null;
      }
      return actions;
    }

    getHeldActionsSet() {
      return new Set(this.pressedMoveMap.values());
    }

    queueShoot() {
      this.pendingShoot = true;
    }

    queueBonus() {
      this.pendingBonusCount += 1;
    }

    _startLoop() {
      if (this.running) return;
      this.running = true;
      this.lastTime = performance.now();
      this.physicsAccum = 0;

      const loop = (now) => {
        if (!this.running) return;
        const frameDt = Math.min(Math.max((now - this.lastTime) / 1000, 0), MAX_FRAME_DT);
        this.lastTime = now;

        if (this.started && !this.paused) {
          this.physicsAccum += frameDt;
          let steps = 0;
          while (this.physicsAccum >= FIXED_DT && steps < 4) {
            this.physicsAccum -= FIXED_DT;
            this._stepPhysics(now);
            steps += 1;
          }
          if (steps === 4) {
            this.physicsAccum = 0;
          }
          const alpha = Math.max(0, Math.min(1, this.physicsAccum / FIXED_DT));
          this.render(alpha);
          this._emitHud();
        } else {
          this.render(1);
        }

        this.rafId = requestAnimationFrame(loop);
      };

      this.rafId = requestAnimationFrame(loop);
    }

    _syncAllPrevPositions() {
      this.PT.syncPrevPosition();
      this.PT.getBullet().syncPrevPosition();
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        this.enemyObj[i].syncPrevPosition();
        this.enemyObj[i].getBullet().syncPrevPosition();
      }
    }

    // 固定 60 Hz 整數物理步（玩家 2px、子彈 4px、敵軍精確整數步進）
    _stepPhysics(now) {
      this._syncAllPrevPositions();
      this.substepCounter = (this.substepCounter + 1) % SUBSTEPS_PER_ORIG_TICK;
      const isOrigTick = this.substepCounter === 0; // 每 2 步 = 原版 30 Hz

      this.playerMove(now);
      this.enemyMove(isOrigTick);
      this.bulletMove();
      this.checkPlayerBullet();
      this.checkEnemyBullet();

      if (isOrigTick) {
        this._advanceTimers();
      }
    }

    _advanceTimers() {
      this.PT.advanceDeadAnim();
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        this.enemyObj[i].advanceDeadAnim();
      }

      if (this.stage_title_count !== 0) {
        this.stage_title_count -= 1;
      }

      if (this.PT.getLife() === 0 && this.gameover_sound_count === 1) {
        this.sound.play('gameover');
        this.gameover_sound_count -= 1;
      }

      if (this.enemyObj.length > 0 && this.enemy_dead_count === this.enemyObj.length) {
        if (this.over_clear_key === 90) {
          if (this.stage_flag !== 3) this.sound.play('clear');
          else this.sound.play('allclear');
          this.over_clear_key -= 1;
        } else if (this.over_clear_key !== 0) {
          this.over_clear_key -= 1;
        } else if (this.stage_flag === 1) {
          this.loadStage(2, false);
        } else if (this.stage_flag === 2) {
          this.loadStage(3, false);
        } else {
          this.loadStage(1, true);
        }
      }
    }

    clear() {
      this.bulletObj = [];
      this.enemyObj = [];
      this.wallObj = [];
    }

    reset(stage) {
      this.enemy_dead_count = 0;
      this.over_clear_key = 90;
      this.gameover_sound_count = 1;
      this.stage_title_count = 60;
      this.stage_flag = stage;
      this.PT.setDefaultPosition();
      this.PT.bullet.setNotVisible();
      this.clear();
    }

    // 1:1 對應 Controller::loadStage1 ~ loadStage3（含 row->X、column->Y 轉置對應）
    loadStage(stage, playStartSound) {
      const stageNum = [1, 2, 3].includes(stage) ? stage : 1;
      this.reset(stageNum);

      const mapData = this.maps[stageNum] || [];
      for (let j = 0; j < mapData.length; j += 1) {
        const cell = mapData[j];
        if (cell === 0) continue;
        const row = Math.floor(j / BOARD_WIDTH);
        const col = j % BOARD_WIDTH;
        const openglX = TILE_HEIGHT * row;
        const openglY = TILE_WIDTH * col;

        if (cell === 9) {
          this.wallObj.push(new Wall(openglX, openglY));
        } else {
          this.enemyObj.push(new EnemyTank(openglX, openglY, cell, this.sound));
        }
      }

      // bulletObj[0] 固定為 Player 的子彈
      this.bulletObj.push(this.PT.getBullet());
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        this.bulletObj.push(this.enemyObj[i].getBullet());
      }

      if (playStartSound) {
        this.sound.play('start');
      }
    }

    // 尋找第一個撞到的牆壁（供撞牆精準貼齊 Wall Clamp）
    _findCollidingWall(sp) {
      for (let i = 0; i < this.wallObj.length; i += 1) {
        if (sp.collide(this.wallObj[i])) {
          return this.wallObj[i];
        }
      }
      return null;
    }

    // 業界標準轉向軌道吸附 + 順向預轉（Battle City / Pac-Man Cornering）：
    // - preferredCrossSign (-1 / 0 / +1)：若玩家同時按住另一個垂直軸方向（如按著右再按上，
    //   則 preferredCrossSign = +1），只允許順著該方向吸附，絕不往反方向（左）拉扯！
    _tryCornerAssist(action, targetDir, step, preferredCrossSign = 0) {
      const origX = this.PT.pos_x;
      const origY = this.PT.pos_y;
      const isVertical = action === KEY_ACTION.UP || action === KEY_ACTION.DOWN;

      const checkClearAt = (testX, testY) => {
        const savedX = this.PT.pos_x;
        const savedY = this.PT.pos_y;
        let nextX = testX;
        let nextY = testY;
        if (action === KEY_ACTION.UP) nextY = Math.min(CANVAS_HEIGHT - TILE_HEIGHT, testY + step);
        else if (action === KEY_ACTION.DOWN) nextY = Math.max(0, testY - step);
        else if (action === KEY_ACTION.RIGHT) nextX = Math.min(CANVAS_WIDTH - TILE_WIDTH, testX + step);
        else if (action === KEY_ACTION.LEFT) nextX = Math.max(0, testX - step);

        if (nextX === testX && nextY === testY) return false;
        this.PT.pos_x = nextX;
        this.PT.pos_y = nextY;
        const clear = !this.isWall(this.PT) && !this.isTankPT();
        this.PT.pos_x = savedX;
        this.PT.pos_y = savedY;
        return clear;
      };

      const coord = isVertical ? origX : origY;
      const tileSize = isVertical ? TILE_WIDTH : TILE_HEIGHT;
      const maxCoord = (isVertical ? CANVAS_WIDTH : CANVAS_HEIGHT) - tileSize;
      const rem = coord % tileSize;
      if (rem === 0) return false;

      const candidates = [];
      const distNeg = rem;
      const distPos = tileSize - rem;

      if (distNeg <= SNAP_SLIDE_PX && (preferredCrossSign === 0 || preferredCrossSign < 0)) {
        candidates.push({ target: coord - distNeg, dist: distNeg, sign: -1 });
      }
      if (distPos <= SNAP_SLIDE_PX && (preferredCrossSign === 0 || preferredCrossSign > 0)) {
        const target = Math.min(maxCoord, coord + distPos);
        if (target !== coord) {
          candidates.push({ target, dist: target - coord, sign: 1 });
        }
      }
      candidates.sort((a, b) => a.dist - b.dist);

      for (let i = 0; i < candidates.length; i += 1) {
        const c = candidates[i];
        const alignedX = isVertical ? c.target : origX;
        const alignedY = isVertical ? origY : c.target;
        if (!checkClearAt(alignedX, alignedY)) continue;

        // 距離 <= SNAP_INSTANT_PX (8px)：直接瞬吸整數格線並立即前進 1 步（正宗 Battle City 俐落過彎）
        if (c.dist <= SNAP_INSTANT_PX) {
          let nextX = alignedX;
          let nextY = alignedY;
          if (action === KEY_ACTION.UP) nextY += step;
          else if (action === KEY_ACTION.DOWN) nextY -= step;
          else if (action === KEY_ACTION.RIGHT) nextX += step;
          else if (action === KEY_ACTION.LEFT) nextX -= step;

          this.PT.pos_x = nextX;
          this.PT.pos_y = nextY;
          if (!this.isWall(this.PT) && !this.isTankPT()) {
            this.PT.setDirection(targetDir);
            return true;
          }
          this.PT.pos_x = origX;
          this.PT.pos_y = origY;
        }

        // 9..16px：平滑滑向暢通格線
        const slideDelta = c.sign * Math.min(step, c.dist);
        this.PT.pos_x = isVertical ? origX + slideDelta : origX;
        this.PT.pos_y = isVertical ? origY : origY + slideDelta;
        if (!this.isWall(this.PT) && !this.isTankPT()) {
          this.PT.setDirection(targetDir);
          return true;
        }
        this.PT.pos_x = origX;
        this.PT.pos_y = origY;
      }

      return false;
    }

    _movePlayer(action, step, applyFacingWhenBlocked = true, preferredCrossSign = 0) {
      if (step <= 0) return false;
      const prevX = this.PT.pos_x;
      const prevY = this.PT.pos_y;
      const prevDir = this.PT.getDirection();
      let targetDir = prevDir;

      switch (action) {
        case KEY_ACTION.RIGHT:
          this.PT.moveRight(step);
          targetDir = EAST;
          break;
        case KEY_ACTION.UP:
          this.PT.moveUp(step);
          targetDir = NORTH;
          break;
        case KEY_ACTION.LEFT:
          this.PT.moveLeft(step);
          targetDir = WEST;
          break;
        case KEY_ACTION.DOWN:
          this.PT.moveDown(step);
          targetDir = SOUTH;
          break;
        default:
          return false;
      }

      this.PT.setDirection(targetDir);

      const hitTank = this.isTankPT();
      const hitWallObj = !hitTank ? this._findCollidingWall(this.PT) : null;
      if (hitTank || hitWallObj) {
        // 撞牆先精準貼齊牆壁邊緣（Swept Wall Clamp），消除留縫卡牆
        this.PT.pos_x = prevX;
        this.PT.pos_y = prevY;

        if (hitWallObj) {
          let clamped = false;
          if (action === KEY_ACTION.RIGHT && hitWallObj.pos_x - TILE_WIDTH > prevX) {
            this.PT.pos_x = hitWallObj.pos_x - TILE_WIDTH;
            clamped = true;
          } else if (action === KEY_ACTION.LEFT && hitWallObj.pos_x + TILE_WIDTH < prevX) {
            this.PT.pos_x = hitWallObj.pos_x + TILE_WIDTH;
            clamped = true;
          } else if (action === KEY_ACTION.UP && hitWallObj.pos_y - TILE_HEIGHT > prevY) {
            this.PT.pos_y = hitWallObj.pos_y - TILE_HEIGHT;
            clamped = true;
          } else if (action === KEY_ACTION.DOWN && hitWallObj.pos_y + TILE_HEIGHT < prevY) {
            this.PT.pos_y = hitWallObj.pos_y + TILE_HEIGHT;
            clamped = true;
          }
          if (clamped && !this.isWall(this.PT) && !this.isTankPT()) {
            this.PT.setDirection(targetDir);
            return true;
          }
          this.PT.pos_x = prevX;
          this.PT.pos_y = prevY;

          if (this._tryCornerAssist(action, targetDir, step, preferredCrossSign)) {
            return true;
          }
        }

        this.PT.setDirection(applyFacingWhenBlocked ? targetDir : prevDir);
        return false;
      }

      const moved = this.PT.pos_x !== prevX || this.PT.pos_y !== prevY;
      if (!moved && !applyFacingWhenBlocked) {
        this.PT.setDirection(prevDir);
      }
      return moved;
    }

    _getCrossAxisSign(primaryAction, secondaryAction) {
      if (!secondaryAction) return 0;
      const primaryVertical = primaryAction === KEY_ACTION.UP || primaryAction === KEY_ACTION.DOWN;
      if (primaryVertical) {
        if (secondaryAction === KEY_ACTION.RIGHT) return 1;
        if (secondaryAction === KEY_ACTION.LEFT) return -1;
      } else {
        if (secondaryAction === KEY_ACTION.UP) return 1;
        if (secondaryAction === KEY_ACTION.DOWN) return -1;
      }
      return 0;
    }

    playerMove(now) {
      if (this.pendingBonusCount > 0) {
        const times = this.pendingBonusCount;
        this.pendingBonusCount = 0;
        this.PT.bonus(3 * times);
        this.bonusUsedCount += times;
        this.gameover_sound_count = 1;
        this.sound.play('reminder');
      }

      if (!this.PT.getIfdead()) {
        const candidates = this._getOrderedMoveActions(now);
        if (candidates.length > 0) {
          const step = this.PT.getSpeed() / SUBSTEPS_PER_ORIG_TICK; // 固定整數 2px（整除 16 / 32）
          let moved = false;
          for (let i = 0; i < candidates.length; i += 1) {
            const isLastCandidate = i === candidates.length - 1;
            const preferredCross = i === 0 && candidates.length > 1
              ? this._getCrossAxisSign(candidates[0], candidates[1])
              : 0;
            if (this._movePlayer(candidates[i], step, isLastCandidate, preferredCross)) {
              // 若執行到的是緩衝方向，消費掉該緩衝
              if (candidates[i] === this.turnBufferAction) {
                this.turnBufferAction = null;
              }
              moved = true;
              break;
            }
          }
          if (!moved) {
            const dirMap = {
              [KEY_ACTION.UP]: NORTH,
              [KEY_ACTION.RIGHT]: EAST,
              [KEY_ACTION.DOWN]: SOUTH,
              [KEY_ACTION.LEFT]: WEST
            };
            if (dirMap[candidates[0]] !== undefined) {
              this.PT.setDirection(dirMap[candidates[0]]);
            }
          }
        }

        if (this.pendingShoot) {
          this.pendingShoot = false;
          this.PT.shoot();
        }
      } else {
        this.turnBufferAction = null;
        this.pendingShoot = false;
      }
    }

    enemyMove(isOrigTick) {
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        const enemy = this.enemyObj[i];
        if (enemy.getIfdead()) continue;

        const step = enemy.consumeIntegerStep();
        const eai = isOrigTick ? randInt(100) : 99;
        if (eai < 2) {
          const prevX = enemy.pos_x;
          const prevY = enemy.pos_y;
          if (eai === 0) {
            if (enemy.getPosX() > this.PT.getPosX()) {
              if (step > 0) enemy.moveLeft(step); else enemy.setDirection(WEST);
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.pos_x = prevX;
                enemy.pos_y = prevY;
                enemy.setOtherDirection();
              }
              enemy.shoot();
            } else {
              if (step > 0) enemy.moveRight(step); else enemy.setDirection(EAST);
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.pos_x = prevX;
                enemy.pos_y = prevY;
                enemy.setOtherDirection();
              }
              enemy.shoot();
            }
          } else if (enemy.getPosY() > this.PT.getPosY()) {
            if (step > 0) enemy.moveDown(step); else enemy.setDirection(SOUTH);
            if (this.isTank(enemy) || this.isWall(enemy)) {
              enemy.pos_x = prevX;
              enemy.pos_y = prevY;
              enemy.setOtherDirection();
            }
            enemy.shoot();
          } else {
            if (step > 0) enemy.moveUp(step); else enemy.setDirection(NORTH);
            if (this.isTank(enemy) || this.isWall(enemy)) {
              enemy.pos_x = prevX;
              enemy.pos_y = prevY;
              enemy.setOtherDirection();
            }
            enemy.shoot();
          }
        } else if (step > 0) {
          const prevX = enemy.pos_x;
          const prevY = enemy.pos_y;
          switch (enemy.getDirection()) {
            case NORTH:
              enemy.moveUp(step);
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.pos_x = prevX;
                enemy.pos_y = prevY;
                enemy.setOtherDirection();
              }
              break;
            case EAST:
              enemy.moveRight(step);
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.pos_x = prevX;
                enemy.pos_y = prevY;
                enemy.setOtherDirection();
              }
              break;
            case SOUTH:
              enemy.moveDown(step);
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.pos_x = prevX;
                enemy.pos_y = prevY;
                enemy.setOtherDirection();
              }
              break;
            case WEST:
              enemy.moveLeft(step);
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.pos_x = prevX;
                enemy.pos_y = prevY;
                enemy.setOtherDirection();
              }
              break;
          }
        }
      }
    }

    isTank(sp) {
      if (sp.collide(this.PT)) return true;
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        if (sp === this.enemyObj[i]) continue;
        if (sp.collide(this.enemyObj[i])) return true;
      }
      return false;
    }

    isWall(sp) {
      const isBullet = sp instanceof Bullet;
      for (let i = 0; i < this.wallObj.length; i += 1) {
        const hit = isBullet
          ? sp.collideSprite(this.wallObj[i])
          : sp.collide(this.wallObj[i]);
        if (hit) return true;
      }
      return false;
    }

    isTankPT() {
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        if (this.PT.collide(this.enemyObj[i])) return true;
      }
      return false;
    }

    checkPlayerBullet() {
      let flag = false;
      const playerBullet = this.bulletObj[0];
      if (!playerBullet || !playerBullet.isVisible()) return;

      playerBullet.goAhead(playerBullet.getSpeed() / SUBSTEPS_PER_ORIG_TICK);

      for (let i = 0; !flag && i < this.enemyObj.length; i += 1) {
        flag = playerBullet.collideSprite(this.enemyObj[i]);
        if (flag && !this.enemyObj[i].getIfdead()) {
          this.enemyObj[i].setDead();
          this.enemy_dead_count += 1;
          this.totalKills += 1;
          playerBullet.setNotVisible();
        }
      }

      if (playerBullet.isVisible()) {
        for (let i = 1; !flag && i < this.bulletObj.length; i += 1) {
          if (!this.bulletObj[i].isVisible()) continue;
          flag = playerBullet.collideBullet(this.bulletObj[i]);
          if (flag) {
            this.bulletObj[i].setNotVisible();
            playerBullet.setNotVisible();
            this.sound.play('bulletcollide');
          }
        }
      }

      if (!flag && this.isWall(playerBullet)) {
        playerBullet.setNotVisible();
      }
    }

    checkEnemyBullet() {
      let flag = false;
      for (let i = 1; !flag && i < this.bulletObj.length; i += 1) {
        if (this.bulletObj[i].isVisible()) {
          flag = this.bulletObj[i].collideSprite(this.PT);
        }
        if (flag) {
          this.bulletObj[i].setNotVisible();
          this.PT.setDead();
        }
      }
    }

    bulletMove() {
      for (let i = 1; i < this.bulletObj.length; i += 1) {
        if (this.bulletObj[i].isVisible()) {
          this.bulletObj[i].goAhead(this.bulletObj[i].getSpeed() / SUBSTEPS_PER_ORIG_TICK);
          if (this.isWall(this.bulletObj[i])) {
            this.bulletObj[i].setNotVisible();
          }
        }
      }
    }

    // OpenGL 左下原點 -> HTML5 Canvas 左上原點轉換繪製
    _drawGL(img, openglX, openglY) {
      if (!img) return;
      const canvasY = CANVAS_HEIGHT - openglY - img.height;
      this.ctx.drawImage(img, Math.round(openglX), Math.round(canvasY));
    }

    render(alpha = 1) {
      if (!this.images) return;
      const drawFn = this._drawGL.bind(this);
      this.ctx.imageSmoothingEnabled = false;
      this.ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      // 1. 地板
      drawFn(this.images.floor, 0, 0);

      // 2. 牆壁
      for (let i = 0; i < this.wallObj.length; i += 1) {
        this.wallObj[i].display(drawFn, this.images);
      }

      // 3. 敵軍與玩家坦克（以 Lerp alpha 內插繪製，任意更新率螢幕皆零跳格）
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        this.enemyObj[i].display(drawFn, this.images, alpha);
      }
      this.PT.display(drawFn, this.images, alpha);

      // 4. 關卡與結局訊息橫幅（計數器已移至固定物理步推進，渲染層純繪製）
      this._showGameMessage(drawFn);
    }

    _showGameMessage(drawFn) {
      const centerX4 = CANVAS_WIDTH / 2 - TILE_WIDTH * 4; // 128
      const centerX6 = CANVAS_WIDTH / 2 - TILE_WIDTH * 6; // 64
      const centerY = CANVAS_HEIGHT / 2 - TILE_HEIGHT;    // 224

      if (this.stage_title_count !== 0) {
        if (this.stage_flag === 1) drawFn(this.images.stage1start, centerX4, centerY);
        else if (this.stage_flag === 2) drawFn(this.images.stage2start, centerX4, centerY);
        else if (this.stage_flag === 3) drawFn(this.images.stage3start, centerX4, centerY);
      }

      if (this.PT.getLife() === 0) {
        drawFn(this.images.gameover, centerX4, centerY);
      }

      if (this.enemyObj.length > 0 && this.enemy_dead_count === this.enemyObj.length) {
        drawFn(this.images.stageclear, centerX6, centerY);
      }
    }

    _emitHud() {
      const totalEnemies = this.enemyObj.length;
      const aliveEnemies = Math.max(0, totalEnemies - this.enemy_dead_count);
      let status = 'READY';
      if (this.PT.getLife() === 0) status = 'GAME OVER';
      else if (totalEnemies > 0 && aliveEnemies === 0) status = 'STAGE CLEAR';
      else if (!this.started) status = 'STANDBY';
      else if (this.paused) status = 'PAUSED';
      else status = 'PLAYING';

      const snapshot = `${this.stage_flag}|${this.PT.getLife()}|${aliveEnemies}|${totalEnemies}|${this.totalKills}|${status}|${this.started}|${this.paused}`;
      if (snapshot === this.lastHudSnapshot) return;
      this.lastHudSnapshot = snapshot;

      this.onHudUpdate({
        stage: this.stage_flag,
        life: this.PT.getLife(),
        aliveEnemies,
        totalEnemies,
        totalKills: this.totalKills,
        bonusUsedCount: this.bonusUsedCount,
        status,
        started: this.started,
        paused: this.paused
      });
    }
  }

  // ---------------------------------------------------------
  // 頁面初始化與互動綁定
  // ---------------------------------------------------------
  function initApp() {
    const canvas = document.getElementById('game-canvas');
    const overlay = document.getElementById('start-overlay');
    const startBtn = document.getElementById('btn-start');
    const pauseBtn = document.getElementById('btn-pause');
    const restartBtn = document.getElementById('btn-restart');
    const bonusBtn = document.getElementById('btn-bonus');
    const muteBtn = document.getElementById('btn-mute');
    const themeBtn = document.getElementById('btn-theme');
    const stageButtons = document.querySelectorAll('[data-stage]');

    const hudStage = document.getElementById('hud-stage');
    const hudLife = document.getElementById('hud-life');
    const hudEnemies = document.getElementById('hud-enemies');
    const hudKills = document.getElementById('hud-kills');
    const hudStatus = document.getElementById('hud-status');
    const toastEl = document.getElementById('toast-banner');

    // 全站主題與字體縮放同步（對齊 as-202te fin-lab-theme / fin-lab-font-scale）
    const THEME_KEY = 'fin-lab-theme';
    const FONT_KEY = 'fin-lab-font-scale';

    function applyTheme(theme) {
      const normalized = theme === 'light' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', normalized);
      if (themeBtn) {
        themeBtn.textContent = normalized === 'dark' ? '切換淺色' : '切換深色';
        themeBtn.setAttribute('aria-pressed', normalized === 'light' ? 'true' : 'false');
      }
      try {
        localStorage.setItem(THEME_KEY, normalized);
      } catch (_) {}
    }

    function applyFontScale() {
      try {
        const scale = parseFloat(localStorage.getItem(FONT_KEY));
        if (!Number.isNaN(scale) && scale >= 0.85 && scale <= 1.6) {
          document.documentElement.style.setProperty('--font-scale', String(scale));
        }
      } catch (_) {}
    }

    let savedTheme = 'dark';
    try {
      savedTheme = localStorage.getItem(THEME_KEY) || 'dark';
    } catch (_) {}
    applyTheme(savedTheme);
    applyFontScale();

    let toastTimer = null;
    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.classList.remove('is-visible');
      }, 1800);
    }

    const sound = new global.TankSoundManager();
    const controller = new TankBattleController(
      canvas,
      sound,
      global.TANK_STAGE_MAPS,
      (hud) => {
        hudStage.textContent = `STAGE ${hud.stage} / 3`;
        hudLife.textContent = String(hud.life);
        hudEnemies.textContent = `${hud.aliveEnemies} / ${hud.totalEnemies}`;
        hudKills.textContent = String(hud.totalKills);
        hudStatus.textContent = hud.status;
        hudStatus.dataset.state = hud.status.toLowerCase().replace(/\s+/g, '-');

        if (pauseBtn) {
          pauseBtn.textContent = hud.paused ? '繼續 (P)' : '暫停 (P)';
          pauseBtn.disabled = !hud.started;
        }
        stageButtons.forEach((btn) => {
          const isCurrent = Number(btn.dataset.stage) === hud.stage;
          btn.classList.toggle('is-active', isCurrent);
        });
      }
    );

    function syncMuteBtn() {
      const muted = sound.isMuted();
      muteBtn.textContent = muted ? '音效：關 (M)' : '音效：開 (M)';
      muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
    syncMuteBtn();

    function launchIfNeeded() {
      if (overlay && !overlay.classList.contains('is-hidden')) {
        overlay.classList.add('is-hidden');
      }
      controller.startGame();
    }

    startBtn.addEventListener('click', () => {
      launchIfNeeded();
      canvas.focus();
    });

    pauseBtn.addEventListener('click', () => {
      const paused = controller.togglePause();
      showToast(paused ? '遊戲已暫停' : '遊戲繼續');
      pauseBtn.blur();
      canvas.focus();
    });

    restartBtn.addEventListener('click', () => {
      if (overlay) overlay.classList.add('is-hidden');
      controller.restartGame(1);
      showToast('已從 Stage 1 重新開始');
      restartBtn.blur();
      canvas.focus();
    });

    bonusBtn.addEventListener('click', () => {
      if (overlay) overlay.classList.add('is-hidden');
      controller.triggerBonusLife();
      showToast('F1 密技啟動：生命 +3！');
      bonusBtn.blur();
      canvas.focus();
    });

    muteBtn.addEventListener('click', () => {
      const muted = sound.toggleMute();
      syncMuteBtn();
      showToast(muted ? '已靜音' : '已開啟音效');
      muteBtn.blur();
      canvas.focus();
    });

    themeBtn.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
      themeBtn.blur();
      canvas.focus();
    });

    stageButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = Number(btn.dataset.stage);
        if (overlay) overlay.classList.add('is-hidden');
        controller.jumpToStage(target);
        showToast(`切換至 Stage ${target}`);
        btn.blur();
        canvas.focus();
      });
    });

    // 統一以 e.code 對應實體鍵盤位置，完全不受中文輸入法（IME）或 CapsLock 影響
    const MOVE_BY_CODE = {
      ArrowUp: KEY_ACTION.UP,
      KeyW: KEY_ACTION.UP,
      ArrowDown: KEY_ACTION.DOWN,
      KeyS: KEY_ACTION.DOWN,
      ArrowLeft: KEY_ACTION.LEFT,
      KeyA: KEY_ACTION.LEFT,
      ArrowRight: KEY_ACTION.RIGHT,
      KeyD: KEY_ACTION.RIGHT
    };

    const padButtons = document.querySelectorAll('[data-pad]');
    function syncPadHighlights() {
      const held = controller.getHeldActionsSet();
      padButtons.forEach((btn) => {
        const act = btn.dataset.pad;
        if (act !== KEY_ACTION.SHOOT) {
          btn.classList.toggle('is-pressed', held.has(act));
        }
      });
    }

    window.addEventListener('keydown', (e) => {
      const moveAction = MOVE_BY_CODE[e.code];
      if (moveAction || e.code === 'Space' || e.code === 'F1') {
        e.preventDefault();
      }

      // 永遠無條件更新方向按鍵狀態表（即使在開局瞬間、暫停或復活中也不漏鍵）
      if (moveAction) {
        controller.pressMove(e.code, moveAction, e.repeat);
        syncPadHighlights();
      }

      if (!controller.started && (moveAction || e.code === 'Space' || e.code === 'Enter')) {
        launchIfNeeded();
      }

      if (e.code === 'F1') {
        if (!e.repeat) {
          if (!controller.started) launchIfNeeded();
          controller.queueBonus();
          showToast('F1 密技啟動：生命 +3！');
        }
        return;
      }

      if (e.code === 'KeyP' && !e.repeat) {
        const paused = controller.togglePause();
        showToast(paused ? '遊戲已暫停' : '遊戲繼續');
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        const muted = sound.toggleMute();
        syncMuteBtn();
        showToast(muted ? '已靜音' : '已開啟音效');
        return;
      }

      if (e.code === 'KeyR' && !e.repeat && controller.started) {
        controller.restartGame(1);
        syncPadHighlights();
        showToast('已從 Stage 1 重新開始');
        return;
      }

      if (controller.started && !controller.paused && e.code === 'Space' && !e.repeat) {
        controller.queueShoot();
      }
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      if (MOVE_BY_CODE[e.code]) {
        controller.releaseMove(e.code);
        syncPadHighlights();
      }
    });

    // 失焦或切換分頁時清空狀態表，徹底避免卡鍵（Stuck Keys）
    window.addEventListener('blur', () => {
      controller.clearAllInputs();
      syncPadHighlights();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        controller.clearAllInputs();
        syncPadHighlights();
      }
    });

    // 觸控 / 滑鼠虛擬按鍵綁定
    padButtons.forEach((btn) => {
      const action = btn.dataset.pad;
      const padId = `pad:${action}`;
      const press = (e) => {
        e.preventDefault();
        launchIfNeeded();
        if (action === KEY_ACTION.SHOOT) {
          btn.classList.add('is-pressed');
          controller.queueShoot();
        } else {
          controller.pressMove(padId, action, false);
          syncPadHighlights();
        }
      };
      const release = (e) => {
        e.preventDefault();
        if (action === KEY_ACTION.SHOOT) {
          btn.classList.remove('is-pressed');
        } else {
          controller.releaseMove(padId);
          syncPadHighlights();
        }
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointerleave', release);
      btn.addEventListener('pointercancel', release);
    });

    // 啟動資源載入
    controller.init().catch((err) => {
      const msgEl = document.getElementById('overlay-subtitle');
      if (msgEl) {
        msgEl.textContent = err.message || '素材載入失敗，請確認 web/assets/ 檔案完整。';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', initApp);
})(window);
