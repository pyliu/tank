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
  const TICK_MS = 33; // 原版 glutTimerFunc(33, nextFrame, 0) ≈ 30 FPS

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
      this.speed = 4;
      this.direction = randInt(4);
    }

    getPosX() { return this.pos_x; }
    getPosY() { return this.pos_y; }
    getSpeed() { return this.speed; }
    getDirection() { return this.direction; }
    setDirection(dir) { this.direction = dir; }
    setOtherDirection() {}

    moveDown() {
      this.direction = SOUTH;
      this.pos_y -= this.speed;
      if (this.pos_y < 0) {
        this.direction = randInt(4);
        this.pos_y = 0;
      }
    }

    moveLeft() {
      this.direction = WEST;
      this.pos_x -= this.speed;
      if (this.pos_x < 0) {
        this.direction = randInt(4);
        this.pos_x = 0;
      }
    }

    moveRight() {
      this.direction = EAST;
      this.pos_x += this.speed;
      if (this.pos_x + TILE_WIDTH > CANVAS_WIDTH) {
        this.direction = randInt(4);
        this.pos_x = CANVAS_WIDTH - TILE_WIDTH;
      }
    }

    moveUp() {
      this.direction = NORTH;
      this.pos_y += this.speed;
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

    display(drawFn, images) {
      drawFn(images.bullet, this.pos_x, this.pos_y);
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
    }

    setNotVisible() {
      this.pos_x = -3;
      this.pos_y = -3;
      this.visible = false;
    }

    goAhead() {
      if (!this.visible) return;
      switch (this.direction) {
        case NORTH:
          this.pos_y += this.speed;
          if (this.pos_y > CANVAS_HEIGHT - 2) this.setNotVisible();
          break;
        case EAST:
          this.pos_x += this.speed;
          if (this.pos_x > CANVAS_WIDTH - 2) this.setNotVisible();
          break;
        case SOUTH:
          this.pos_y -= this.speed;
          if (this.pos_y < 0) this.setNotVisible();
          break;
        case WEST:
          this.pos_x -= this.speed;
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
      }
    }

    setDefaultPosition() {
      this.pos_x = 0;
      this.pos_y = TILE_HEIGHT * (BOARD_HEIGHT - 1);
    }

    reset() {
      if (this.life !== 0) {
        this.sound.play('reminder');
        this.ifdead = false;
        this.dead_frame_count = 10;
      }
    }

    resetAll() {
      this.life = 3;
      this.ifdead = false;
      this.dead_frame_count = 10;
      this.pos_x = 0;
      this.pos_y = TILE_HEIGHT * (BOARD_HEIGHT - 1);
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

    display(drawFn, images, advanceFrame) {
      if (!this.ifdead) {
        const spriteByDir = [images.ptUp, images.ptRight, images.ptDown, images.ptLeft];
        drawFn(spriteByDir[this.direction] || images.ptUp, this.pos_x, this.pos_y);
      } else if (this.dead_frame_count > 0) {
        const dieImg = this.dead_frame_count % 2 === 0 ? images.die1 : images.die2;
        drawFn(dieImg, this.pos_x, this.pos_y);
        if (advanceFrame) {
          this.dead_frame_count -= 1;
          if (this.dead_frame_count === 0) {
            this.reset();
          }
        }
      }
      if (this.bullet.isVisible()) {
        this.bullet.display(drawFn, images);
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
      this.direction = randInt(4);
      this.pos_x = x;
      this.pos_y = y;
      this.dead_frame_count = 10;
      this.ifdead = false;
      this.bullet = new Bullet(8);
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

    display(drawFn, images, advanceFrame) {
      if (!this.ifdead) {
        const spriteByDir = [images.etUp, images.etRight, images.etDown, images.etLeft];
        drawFn(spriteByDir[this.direction] || images.etUp, this.pos_x, this.pos_y);
      } else if (this.dead_frame_count !== 0) {
        const dieImg = this.dead_frame_count % 2 === 0 ? images.die1 : images.die2;
        drawFn(dieImg, this.pos_x, this.pos_y);
        if (advanceFrame) {
          this.dead_frame_count -= 1;
        }
      } else {
        this.pos_x = -(TILE_WIDTH * 2);
        this.pos_y = -(TILE_HEIGHT * 2);
      }
      if (this.bullet.isVisible()) {
        this.bullet.display(drawFn, images);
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
      this.keyBuffer = [];
      this.heldMoveKey = null;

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
      this.accumulator = 0;
    }

    init() {
      return loadAllImages().then((images) => {
        this.images = images;
        this.loadStage(1, false);
        this.render(false);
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
      this.keyBuffer = [];
      this.heldMoveKey = null;
      this.PT.resetAll();
      this.loadStage(stage, true);
      this.render(false);
      this._startLoop();
      this._emitHud();
    }

    jumpToStage(stage) {
      this.sound.unlock();
      this.started = true;
      this.paused = false;
      this.keyBuffer = [];
      if (this.PT.getLife() <= 0) {
        this.PT.resetAll();
      } else {
        this.PT.bullet.setNotVisible();
      }
      this.loadStage(stage, stage === 1);
      this.render(false);
      this._startLoop();
      this._emitHud();
    }

    togglePause() {
      if (!this.started) return false;
      this.paused = !this.paused;
      if (!this.paused) {
        this.lastTime = performance.now();
        this.accumulator = 0;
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

    addKeyBuffer(action) {
      if (this.keyBuffer.length < 10) {
        this.keyBuffer.push(action);
      }
    }

    setHeldMove(action) {
      this.heldMoveKey = action;
    }

    clearHeldMove(action) {
      if (this.heldMoveKey === action) {
        this.heldMoveKey = null;
      }
    }

    _startLoop() {
      if (this.running) return;
      this.running = true;
      this.lastTime = performance.now();
      this.accumulator = 0;

      const loop = (now) => {
        if (!this.running) return;
        const delta = Math.min(now - this.lastTime, 100);
        this.lastTime = now;

        if (this.started && !this.paused) {
          this.accumulator += delta;
          while (this.accumulator >= TICK_MS) {
            this.accumulator -= TICK_MS;
            this.tick();
          }
        } else {
          this.render(false);
        }

        this.rafId = requestAnimationFrame(loop);
      };

      this.rafId = requestAnimationFrame(loop);
    }

    tick() {
      // 持續按住方向鍵時，於每個 33ms 週期若佇列為空自動補入一次，保留 30 FPS 節奏且消除 OS 重複延遲
      if (this.heldMoveKey && this.keyBuffer.length === 0) {
        this.addKeyBuffer(this.heldMoveKey);
      }

      this.enemyAI();
      this.render(true);
      this._emitHud();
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

    enemyAI() {
      this.playerMove();
      this.enemyMove();
      this.bulletMove();
      this.checkPlayerBullet();
      this.checkEnemyBullet();
    }

    playerMove() {
      if (!this.PT.getIfdead()) {
        if (this.keyBuffer.length !== 0) {
          const action = this.keyBuffer.shift();
          switch (action) {
            case KEY_ACTION.RIGHT:
              this.PT.moveRight();
              this.PT.setDirection(EAST);
              if (this.isTankPT() || this.isWall(this.PT)) {
                this.PT.moveLeft();
                this.PT.setDirection(EAST);
              }
              break;
            case KEY_ACTION.UP:
              this.PT.moveUp();
              this.PT.setDirection(NORTH);
              if (this.isTankPT() || this.isWall(this.PT)) {
                this.PT.moveDown();
                this.PT.setDirection(NORTH);
              }
              break;
            case KEY_ACTION.LEFT:
              this.PT.moveLeft();
              this.PT.setDirection(WEST);
              if (this.isTankPT() || this.isWall(this.PT)) {
                this.PT.moveRight();
                this.PT.setDirection(WEST);
              }
              break;
            case KEY_ACTION.DOWN:
              this.PT.moveDown();
              this.PT.setDirection(SOUTH);
              if (this.isTankPT() || this.isWall(this.PT)) {
                this.PT.moveUp();
                this.PT.setDirection(SOUTH);
              }
              break;
            case KEY_ACTION.SHOOT:
              this.PT.shoot();
              break;
            case KEY_ACTION.BONUS:
              this.PT.bonus(3);
              this.bonusUsedCount += 1;
              this.sound.play('reminder');
              break;
          }
        }
      } else {
        // 若 Game Over 狀態按下 F1，仍允許透過密技續命
        const hasBonus = this.keyBuffer.includes(KEY_ACTION.BONUS);
        this.keyBuffer = [];
        if (hasBonus) {
          this.PT.bonus(3);
          this.bonusUsedCount += 1;
          this.gameover_sound_count = 1;
          this.sound.play('reminder');
        }
      }
    }

    enemyMove() {
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        const enemy = this.enemyObj[i];
        if (enemy.getIfdead()) continue;

        const eai = randInt(100);
        if (eai < 2) {
          // 2% 機率朝玩家方向移動並射擊
          if (eai === 0) {
            if (enemy.getPosX() > this.PT.getPosX()) {
              enemy.moveLeft();
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.moveRight();
                enemy.setOtherDirection();
              }
              enemy.shoot();
            } else {
              enemy.moveRight();
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.moveLeft();
                enemy.setOtherDirection();
              }
              enemy.shoot();
            }
          } else if (enemy.getPosY() > this.PT.getPosY()) {
            enemy.moveDown();
            if (this.isTank(enemy) || this.isWall(enemy)) {
              enemy.moveUp();
              enemy.setOtherDirection();
            }
            enemy.shoot();
          } else {
            enemy.moveUp();
            if (this.isTank(enemy) || this.isWall(enemy)) {
              enemy.moveDown();
              enemy.setOtherDirection();
            }
            enemy.shoot();
          }
        } else {
          // 98% 機率維持原方向行進
          switch (enemy.getDirection()) {
            case NORTH:
              enemy.moveUp();
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.moveDown();
                enemy.setOtherDirection();
              }
              break;
            case EAST:
              enemy.moveRight();
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.moveLeft();
                enemy.setOtherDirection();
              }
              break;
            case SOUTH:
              enemy.moveDown();
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.moveUp();
                enemy.setOtherDirection();
              }
              break;
            case WEST:
              enemy.moveLeft();
              if (this.isTank(enemy) || this.isWall(enemy)) {
                enemy.moveRight();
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

      playerBullet.goAhead();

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
          this.bulletObj[i].goAhead();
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

    render(advanceFrame) {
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

      // 3. 敵軍與玩家坦克（含子彈與爆炸動畫）
      for (let i = 0; i < this.enemyObj.length; i += 1) {
        this.enemyObj[i].display(drawFn, this.images, advanceFrame);
      }
      this.PT.display(drawFn, this.images, advanceFrame);

      // 4. 關卡與結局訊息橫幅（1:1 對應 Controller::showGameMessage）
      this._showGameMessage(drawFn, advanceFrame);
    }

    _showGameMessage(drawFn, advanceFrame) {
      const centerX4 = CANVAS_WIDTH / 2 - TILE_WIDTH * 4; // 128
      const centerX6 = CANVAS_WIDTH / 2 - TILE_WIDTH * 6; // 64
      const centerY = CANVAS_HEIGHT / 2 - TILE_HEIGHT;    // 224

      if (this.stage_title_count !== 0) {
        if (this.stage_flag === 1) drawFn(this.images.stage1start, centerX4, centerY);
        else if (this.stage_flag === 2) drawFn(this.images.stage2start, centerX4, centerY);
        else if (this.stage_flag === 3) drawFn(this.images.stage3start, centerX4, centerY);
        if (advanceFrame) {
          this.stage_title_count -= 1;
        }
      }

      if (this.PT.getLife() === 0) {
        drawFn(this.images.gameover, centerX4, centerY);
        if (advanceFrame && this.gameover_sound_count === 1) {
          this.sound.play('gameover');
          this.gameover_sound_count -= 1;
        }
      }

      if (this.enemyObj.length > 0 && this.enemy_dead_count === this.enemyObj.length) {
        drawFn(this.images.stageclear, centerX6, centerY);
        if (advanceFrame) {
          if (this.over_clear_key === 90) {
            if (this.stage_flag !== 3) {
              this.sound.play('clear');
            } else {
              this.sound.play('allclear');
            }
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
    });

    restartBtn.addEventListener('click', () => {
      if (overlay) overlay.classList.add('is-hidden');
      controller.restartGame(1);
      showToast('已從 Stage 1 重新開始');
      canvas.focus();
    });

    bonusBtn.addEventListener('click', () => {
      if (overlay) overlay.classList.add('is-hidden');
      controller.triggerBonusLife();
      showToast('F1 密技啟動：生命 +3！');
      canvas.focus();
    });

    muteBtn.addEventListener('click', () => {
      const muted = sound.toggleMute();
      syncMuteBtn();
      showToast(muted ? '已靜音' : '已開啟音效');
    });

    themeBtn.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    stageButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = Number(btn.dataset.stage);
        if (overlay) overlay.classList.add('is-hidden');
        controller.jumpToStage(target);
        showToast(`切換至 Stage ${target}`);
        canvas.focus();
      });
    });

    // 鍵盤操作映射（保留原版方向鍵、Space、F1，並支援 WASD / P / M / R）
    const MOVE_KEYS = {
      ArrowUp: KEY_ACTION.UP,
      KeyW: KEY_ACTION.UP,
      ArrowDown: KEY_ACTION.DOWN,
      KeyS: KEY_ACTION.DOWN,
      ArrowLeft: KEY_ACTION.LEFT,
      KeyA: KEY_ACTION.LEFT,
      ArrowRight: KEY_ACTION.RIGHT,
      KeyD: KEY_ACTION.RIGHT
    };

    window.addEventListener('keydown', (e) => {
      const moveAction = MOVE_KEYS[e.code];
      if (moveAction || e.code === 'Space' || e.code === 'F1') {
        e.preventDefault();
      }

      if (!controller.started && (moveAction || e.code === 'Space' || e.code === 'Enter')) {
        launchIfNeeded();
      }

      if (e.code === 'F1') {
        if (!e.repeat) {
          if (!controller.started) launchIfNeeded();
          controller.addKeyBuffer(KEY_ACTION.BONUS);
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
        showToast('已從 Stage 1 重新開始');
        return;
      }

      if (!controller.started || controller.paused) return;

      if (moveAction) {
        controller.setHeldMove(moveAction);
        if (!e.repeat) {
          controller.addKeyBuffer(moveAction);
        }
      } else if (e.code === 'Space' && !e.repeat) {
        controller.addKeyBuffer(KEY_ACTION.SHOOT);
      }
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      const moveAction = MOVE_KEYS[e.code];
      if (moveAction) {
        controller.clearHeldMove(moveAction);
      }
    });

    window.addEventListener('blur', () => {
      controller.setHeldMove(null);
    });

    // 觸控 / 滑鼠虛擬按鍵綁定
    document.querySelectorAll('[data-pad]').forEach((btn) => {
      const action = btn.dataset.pad;
      const press = (e) => {
        e.preventDefault();
        launchIfNeeded();
        btn.classList.add('is-pressed');
        if (action === KEY_ACTION.SHOOT) {
          controller.addKeyBuffer(KEY_ACTION.SHOOT);
        } else {
          controller.setHeldMove(action);
          controller.addKeyBuffer(action);
        }
      };
      const release = (e) => {
        e.preventDefault();
        btn.classList.remove('is-pressed');
        if (action !== KEY_ACTION.SHOOT) {
          controller.clearHeldMove(action);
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
