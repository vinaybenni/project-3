/**
 * Carrom Game Core Logic Engine
 */

class Vector {
    constructor(x, y) {
        this.x = x;
        this.y = y;
    }

    add(v) { return new Vector(this.x + v.x, this.y + v.y); }
    sub(v) { return new Vector(this.x - v.x, this.y - v.y); }
    mul(scalar) { return new Vector(this.x * scalar, this.y * scalar); }
    mag() { return Math.sqrt(this.x * this.x + this.y * this.y); }
    normalize() {
        let m = this.mag();
        if (m === 0) return new Vector(0, 0);
        return new Vector(this.x / m, this.y / m);
    }
    dot(v) { return this.x * v.x + this.y * v.y; }
    dist(v) { return this.sub(v).mag(); }
    copy() { return new Vector(this.x, this.y); }
}

const CONSTANTS = {
    BOARD_SIZE: 800,
    FRICTION: 0.985,         // Velocity decay per frame
    RESTITUTION: 0.85,       // Bounciness of collisions
    POCKET_RADIUS: 40,
    STRIKER_RADIUS: 20,
    COIN_RADIUS: 14,
    STRIKER_MASS: 3,
    COIN_MASS: 1,
    MAX_POWER: 40,
    MIN_VELOCITY: 0.1,
    FPS: 60
};

// Physics entities
class CircleEntity {
    constructor(x, y, radius, mass, type, color) {
        this.pos = new Vector(x, y);
        this.vel = new Vector(0, 0);
        this.radius = radius;
        this.mass = mass;
        this.type = type; // 'striker', 'white', 'black', 'queen'
        this.color = color;
        this.isPocketed = false;
    }

    applyFriction() {
        this.vel = this.vel.mul(CONSTANTS.FRICTION);
        if (this.vel.mag() < CONSTANTS.MIN_VELOCITY) {
            this.vel.x = 0;
            this.vel.y = 0;
        }
    }

    update() {
        if (this.isPocketed) return;
        this.pos = this.pos.add(this.vel);
        this.applyFriction();
    }

    draw(ctx) {
        if (this.isPocketed) return;

        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, this.radius, 0, Math.PI * 2);

        if (this.type === 'striker') {
            const gradient = ctx.createRadialGradient(this.pos.x, this.pos.y, 0, this.pos.x, this.pos.y, this.radius);
            gradient.addColorStop(0, '#e8f3f8');
            gradient.addColorStop(0.8, '#a2cbe0');
            gradient.addColorStop(1, '#4285f4');
            ctx.fillStyle = gradient;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#fff';
            ctx.stroke();

            // Striker center dot
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#111';
            ctx.fill();
        } else if (this.type === 'queen') {
            const gradient = ctx.createRadialGradient(this.pos.x - 3, this.pos.y - 3, 2, this.pos.x, this.pos.y, this.radius);
            gradient.addColorStop(0, '#ff6b6b');
            gradient.addColorStop(1, '#c0392b');
            ctx.fillStyle = gradient;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#f1c40f'; // gold rim
            ctx.stroke();

            // star design
            this.drawStar(ctx, this.pos.x, this.pos.y, 5, this.radius * 0.5, this.radius * 0.2, '#f1c40f');

        } else {
            // regular coins
            const isWhite = this.type === 'white';
            const gradient = ctx.createRadialGradient(this.pos.x - 3, this.pos.y - 3, 2, this.pos.x, this.pos.y, this.radius);
            gradient.addColorStop(0, isWhite ? '#ffffff' : '#666666');
            gradient.addColorStop(1, isWhite ? '#dcdde1' : '#2f3640');
            ctx.fillStyle = gradient;
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = isWhite ? '#7f8fa6' : '#111';
            ctx.stroke();

            // inner circle pattern
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, this.radius * 0.6, 0, Math.PI * 2);
            ctx.strokeStyle = isWhite ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.1)';
            ctx.stroke();
        }
    }

    drawStar(ctx, cx, cy, spikes, outerRadius, innerRadius, color) {
        let rot = Math.PI / 2 * 3;
        let x = cx;
        let y = cy;
        let step = Math.PI / spikes;

        ctx.beginPath();
        ctx.moveTo(cx, cy - outerRadius);
        for (let i = 0; i < spikes; i++) {
            x = cx + Math.cos(rot) * outerRadius;
            y = cy + Math.sin(rot) * outerRadius;
            ctx.lineTo(x, y);
            rot += step;

            x = cx + Math.cos(rot) * innerRadius;
            y = cy + Math.sin(rot) * innerRadius;
            ctx.lineTo(x, y);
            rot += step;
        }
        ctx.lineTo(cx, cy - outerRadius);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    }
}

// Global scope initialization
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const boardImg = document.getElementById('board-bg');

// Pockets positions
const POCKETS = [
    new Vector(55, 55),
    new Vector(CONSTANTS.BOARD_SIZE - 55, 55),
    new Vector(55, CONSTANTS.BOARD_SIZE - 55),
    new Vector(CONSTANTS.BOARD_SIZE - 55, CONSTANTS.BOARD_SIZE - 55)
];

const BOARD_LIMITS = {
    minX: 50,
    maxX: CONSTANTS.BOARD_SIZE - 50,
    minY: 50,
    maxY: CONSTANTS.BOARD_SIZE - 50
};

// Baselines for striker placement (approximate positions depending on board design)
// Typically slightly offset from the edges. Assuming 150px from edges.
const BASELINES = {
    bottom: CONSTANTS.BOARD_SIZE - 150,
    top: 150,
    left: 150,
    right: CONSTANTS.BOARD_SIZE - 150,
    length: CONSTANTS.BOARD_SIZE - 300,
    startX: 150,
    endX: CONSTANTS.BOARD_SIZE - 150
};

class Game {
    constructor() {
        this.entities = [];
        this.striker = null;
        this.state = 'MENU'; // MENU, PLACING_STRIKER, AIMING, SIMULATING, GAME_OVER
        this.currentPlayer = 1; // 1 to 4
        this.totalPlayers = 2;
        this.mode = '2p'; // 1p, 2p, 3p, 4p
        this.aiDifficulty = 'normal';

        // Input state
        this.isDragging = false;
        this.dragStart = null;
        this.dragCurrent = null;

        // Game rules state
        this.scores = { 1: 0, 2: 0, 3: 0, 4: 0 };
        this.playerColors = { 1: 'white', 2: 'black', 3: 'white', 4: 'black' };
        this.pocketedThisTurn = [];
        this.queenPocketedBy = null;
        this.queenNeedsCover = false;
        this.foulCommitted = false;

        this.lastFrameTime = performance.now();
        this.initEventListeners();
    }

    initEventListeners() {
        canvas.addEventListener('mousedown', this.onMouseDown.bind(this));
        canvas.addEventListener('mousemove', this.onMouseMove.bind(this));
        canvas.addEventListener('mouseup', this.onMouseUp.bind(this));
        canvas.addEventListener('mouseleave', this.onMouseUp.bind(this));

        // Touch support
        canvas.addEventListener('touchstart', e => {
            const touch = e.touches[0];
            this.onMouseDown({ offsetX: touch.clientX - canvas.getBoundingClientRect().left, offsetY: touch.clientY - canvas.getBoundingClientRect().top });
        }, { passive: true });
        canvas.addEventListener('touchmove', e => {
            const touch = e.touches[0];
            this.onMouseMove({ offsetX: touch.clientX - canvas.getBoundingClientRect().left, offsetY: touch.clientY - canvas.getBoundingClientRect().top });
        }, { passive: true });
        canvas.addEventListener('touchend', this.onMouseUp.bind(this));
    }

    setupCoins() {
        this.entities = [];
        const cx = CONSTANTS.BOARD_SIZE / 2;
        const cy = CONSTANTS.BOARD_SIZE / 2;
        const R = CONSTANTS.COIN_RADIUS * 2;

        // Queen in center
        this.entities.push(new CircleEntity(cx, cy, CONSTANTS.COIN_RADIUS, CONSTANTS.COIN_MASS, 'queen', 'red'));

        // Arrange coins in a circle around queen
        // Inner circle
        for (let i = 0; i < 6; i++) {
            const angle = (Math.PI / 3) * i;
            const type = i % 2 === 0 ? 'white' : 'black';
            this.entities.push(new CircleEntity(cx + Math.cos(angle) * R, cy + Math.sin(angle) * R, CONSTANTS.COIN_RADIUS, CONSTANTS.COIN_MASS, type));
        }

        // Outer circle
        for (let i = 0; i < 12; i++) {
            const angle = (Math.PI / 6) * i + (Math.PI / 12);
            // alternating pattern: W, B, W, B but adjusting to ensure 9 W and 9 B total
            // Since we added 3W and 3B, we need 6W and 6B in outer
            const type = i % 2 === 0 ? 'black' : 'white';
            this.entities.push(new CircleEntity(cx + Math.cos(angle) * R * 1.8, cy + Math.sin(angle) * R * 1.8, CONSTANTS.COIN_RADIUS, CONSTANTS.COIN_MASS, type));
        }

        this.scores = { 1: 0, 2: 0, 3: 0, 4: 0 };
        this.pocketedThisTurn = [];
        this.queenPocketedBy = null;
        this.queenNeedsCover = false;
        this.foulCommitted = false;

        this.resetStriker();
    }

    resetStriker() {
        // Player 1 plays from bottom baseline
        let initX = CONSTANTS.BOARD_SIZE / 2;
        let initY = BASELINES.bottom;

        switch (this.currentPlayer) {
            case 2:
                // If 2P, player 2 plays from top. If 3P/4P, P2 might play from left/right.
                // Assuming standard 2P sits opposite.
                initY = BASELINES.top;
                break;
            case 3:
                initX = BASELINES.left;
                initY = CONSTANTS.BOARD_SIZE / 2;
                break;
            case 4:
                initX = BASELINES.right;
                initY = CONSTANTS.BOARD_SIZE / 2;
                break;
        }

        if (this.striker) {
            this.striker.pos = new Vector(initX, initY);
            this.striker.vel = new Vector(0, 0);
            this.striker.isPocketed = false;
        } else {
            this.striker = new CircleEntity(initX, initY, CONSTANTS.STRIKER_RADIUS, CONSTANTS.STRIKER_MASS, 'striker', 'blue');
            this.entities.push(this.striker);
        }

        this.state = 'PLACING_STRIKER';
    }

    onMouseDown(e) {
        if (this.state !== 'PLACING_STRIKER' && this.state !== 'AIMING') return;
        if (this.mode === '1p' && this.currentPlayer === 2) return; // Block input during AI turn


        const mousePos = new Vector(e.offsetX, e.offsetY);
        const distToStriker = mousePos.dist(this.striker.pos);

        if (this.state === 'PLACING_STRIKER') {
            if (distToStriker < CONSTANTS.STRIKER_RADIUS * 1.5) {
                this.isDragging = true;
                this.state = 'PLACING_STRIKER'; // Still placing
            } else {
                // If clicked far, maybe transition to AIMING or auto-place
                this.state = 'AIMING';
                this.isDragging = true;
                this.dragStart = this.striker.pos.copy();
                this.dragCurrent = mousePos.copy();
            }
        } else if (this.state === 'AIMING') {
            if (distToStriker < CONSTANTS.STRIKER_RADIUS * 2) {
                this.isDragging = true;
                this.dragStart = this.striker.pos.copy();
                this.dragCurrent = mousePos.copy();
            }
        }
    }

    onMouseMove(e) {
        if (!this.isDragging) return;

        const mousePos = new Vector(e.offsetX, e.offsetY);

        if (this.state === 'PLACING_STRIKER') {
            // Move striker along baseline
            let newX = mousePos.x;
            // Clamp to baseline limits
            if (newX < BASELINES.startX + CONSTANTS.STRIKER_RADIUS) newX = BASELINES.startX + CONSTANTS.STRIKER_RADIUS;
            if (newX > BASELINES.endX - CONSTANTS.STRIKER_RADIUS) newX = BASELINES.endX - CONSTANTS.STRIKER_RADIUS;

            this.striker.pos.x = newX;
        } else if (this.state === 'AIMING') {
            this.dragCurrent = mousePos;
        }
    }

    onMouseUp(e) {
        if (!this.isDragging) return;
        this.isDragging = false;

        if (this.state === 'PLACING_STRIKER') {
            // Confirm placement, ready to aim
            this.state = 'AIMING';
        } else if (this.state === 'AIMING') {
            // Shoot
            let pullVector = this.dragStart.sub(this.dragCurrent); // Reverse for slingshot
            let power = pullVector.mag() * 0.15; // tuning factor
            if (power > CONSTANTS.MAX_POWER) power = CONSTANTS.MAX_POWER;

            if (power > 1) { // minimum power to shoot
                this.striker.vel = pullVector.normalize().mul(power);
                this.state = 'SIMULATING';
            } else {
                // Return to placing/aiming
            }
            this.dragStart = null;
            this.dragCurrent = null;
        }
    }

    checkWallCollisions(entity) {
        // Walls
        if (entity.pos.x - entity.radius < BOARD_LIMITS.minX) {
            entity.pos.x = BOARD_LIMITS.minX + entity.radius;
            entity.vel.x *= -CONSTANTS.RESTITUTION;
        } else if (entity.pos.x + entity.radius > BOARD_LIMITS.maxX) {
            entity.pos.x = BOARD_LIMITS.maxX - entity.radius;
            entity.vel.x *= -CONSTANTS.RESTITUTION;
        }

        if (entity.pos.y - entity.radius < BOARD_LIMITS.minY) {
            entity.pos.y = BOARD_LIMITS.minY + entity.radius;
            entity.vel.y *= -CONSTANTS.RESTITUTION;
        } else if (entity.pos.y + entity.radius > BOARD_LIMITS.maxY) {
            entity.pos.y = BOARD_LIMITS.maxY - entity.radius;
            entity.vel.y *= -CONSTANTS.RESTITUTION;
        }
    }

    checkPockets(entity) {
        if (entity.isPocketed) return;

        for (let pocket of POCKETS) {
            // If the center of the entity is close enough to the pocket center
            if (entity.pos.dist(pocket) < CONSTANTS.POCKET_RADIUS - entity.radius * 0.5) {
                entity.isPocketed = true;
                entity.vel = new Vector(0, 0);
                console.log(`${entity.type} pocketed!`);
                // TODO: handle foul if striker, score if coin
            }
        }
    }

    resolveCollisions() {
        for (let i = 0; i < this.entities.length; i++) {
            let e1 = this.entities[i];
            if (e1.isPocketed) continue;

            for (let j = i + 1; j < this.entities.length; j++) {
                let e2 = this.entities[j];
                if (e2.isPocketed) continue;

                let delta = e1.pos.sub(e2.pos);
                let dist = delta.mag();
                let min_dist = e1.radius + e2.radius;

                if (dist < min_dist) {
                    // Collision detected
                    let normal = delta.normalize();
                    let overlap = min_dist - dist;

                    // Positional correction depending on mass
                    let massSum = e1.mass + e2.mass;
                    e1.pos = e1.pos.add(normal.mul(overlap * (e2.mass / massSum)));
                    e2.pos = e2.pos.sub(normal.mul(overlap * (e1.mass / massSum)));

                    // Velocity correction
                    let relativeVel = e1.vel.sub(e2.vel);
                    let velocityAlongNormal = relativeVel.dot(normal);

                    if (velocityAlongNormal > 0) continue; // Moving apart

                    let e = Math.min(CONSTANTS.RESTITUTION, CONSTANTS.RESTITUTION); // Restitution
                    let j_impulse = -(1 + e) * velocityAlongNormal;
                    j_impulse /= (1 / e1.mass + 1 / e2.mass);

                    let impulse = normal.mul(j_impulse);
                    e1.vel = e1.vel.add(impulse.mul(1 / e1.mass));
                    e2.vel = e2.vel.sub(impulse.mul(1 / e2.mass));
                }
            }
        }
    }

    update() {
        if (this.state === 'SIMULATING') {
            let moving = false;
            for (let entity of this.entities) {
                entity.update();
                this.checkWallCollisions(entity);
                this.checkPockets(entity);
                if (entity.vel.mag() > 0 && !entity.isPocketed) moving = true;
            }

            this.resolveCollisions();

            if (!moving) {
                // Turn ended
                this.nextTurn();
            }
        } else if (this.state === 'AI_THINKING') {
            // Wait for AI to take its turn
            if (!this.aiTimeoutSet) {
                this.aiTimeoutSet = true;
                setTimeout(() => this.executeAiTurn(), 1000 + Math.random() * 1000);
            }
        }
    }

    executeAiTurn() {
        this.aiTimeoutSet = false;

        // 1. Put striker on baseline
        let initY = BASELINES.top; // AI is player 2 playing from top
        let bestTarget = this.findBestAiTarget();

        if (bestTarget) {
            // Simple logic: Place striker aligned horizontally with target if possible
            let sX = bestTarget.pos.x;
            if (sX < BASELINES.startX + CONSTANTS.STRIKER_RADIUS) sX = BASELINES.startX + CONSTANTS.STRIKER_RADIUS;
            if (sX > BASELINES.endX - CONSTANTS.STRIKER_RADIUS) sX = BASELINES.endX - CONSTANTS.STRIKER_RADIUS;
            this.striker.pos = new Vector(sX, initY);

            // 2. Calculate shot path
            // Target is a point slightly PAST the target coin towards a pocket
            let pocketUrl = this.getClosestPocket(bestTarget.pos);
            let aimDir = pocketUrl.sub(bestTarget.pos).normalize();

            // Aim at the point on the coin opposite to the pocket
            let hitPoint = bestTarget.pos.sub(aimDir.mul(CONSTANTS.COIN_RADIUS * 2));

            let shotDir = hitPoint.sub(this.striker.pos).normalize();

            // Add error based on difficulty
            let errorMargin = 0;
            switch (this.aiDifficulty) {
                case 'easy': errorMargin = 0.2; break;
                case 'normal': errorMargin = 0.1; break;
                case 'hard': errorMargin = 0.03; break;
                case 'extreme': errorMargin = 0; break;
            }

            let errorAngle = (Math.random() - 0.5) * errorMargin;
            let finalDir = new Vector(
                shotDir.x * Math.cos(errorAngle) - shotDir.y * Math.sin(errorAngle),
                shotDir.x * Math.sin(errorAngle) + shotDir.y * Math.cos(errorAngle)
            );

            let power = CONSTANTS.MAX_POWER * 0.7 + (Math.random() * CONSTANTS.MAX_POWER * 0.3);

            this.striker.vel = finalDir.mul(power);
        } else {
            // Random shot if no clear targets
            this.striker.pos = new Vector(CONSTANTS.BOARD_SIZE / 2, initY);
            let rx = (Math.random() - 0.5);
            let ry = Math.random(); // Must shoot "down" generally
            this.striker.vel = new Vector(rx, ry).normalize().mul(CONSTANTS.MAX_POWER * 0.8);
        }

        this.state = 'SIMULATING';
    }

    findBestAiTarget() {
        let targets = this.entities.filter(e => e.type === 'black' && !e.isPocketed);
        if (targets.length === 0) targets = this.entities.filter(e => e.type === 'queen' && !e.isPocketed);

        if (targets.length === 0) return null;

        // Find coin closest to a pocket with clear path (simple heuristic)
        let best = null;
        let minScore = Infinity;

        for (let target of targets) {
            let closestPocket = this.getClosestPocket(target.pos);
            let distToPocket = target.pos.dist(closestPocket);
            let score = distToPocket; // lower is better
            if (score < minScore) {
                minScore = score;
                best = target;
            }
        }
        return best;
    }

    getClosestPocket(pos) {
        let closest = POCKETS[0];
        let minDist = pos.dist(POCKETS[0]);
        for (let i = 1; i < POCKETS.length; i++) {
            let d = pos.dist(POCKETS[i]);
            if (d < minDist) {
                minDist = d;
                closest = POCKETS[i];
            }
        }
        return closest;
    }

    nextTurn() {
        let extraTurn = false;
        let pColor = this.playerColors[this.currentPlayer];

        let foul = false;
        let pColorPocketed = 0;
        let qPocketed = false;

        for (let type of this.pocketedThisTurn) {
            if (type === 'striker') foul = true;
            else if (type === pColor) pColorPocketed++;
            else if (type === 'queen') qPocketed = true;
        }

        if (foul) {
            console.log("Foul: Pocketed striker.");
            // Penalty: Return a coin of player's color if they have pocketed any
            if (this.scores[this.currentPlayer] > 0) {
                this.scores[this.currentPlayer]--;
                this.returnCoinToBoard(pColor);
            }
            if (this.queenNeedsCover && this.queenPocketedBy === this.currentPlayer) {
                this.returnQueenToBoard();
                this.queenNeedsCover = false;
                this.queenPocketedBy = null;
            }
            extraTurn = false;
        } else {
            // Queen rules
            if (this.queenNeedsCover) {
                if (this.queenPocketedBy === this.currentPlayer) {
                    if (pColorPocketed > 0) {
                        // Covered the queen!
                        this.scores[this.currentPlayer] += 3; // Queen bonus
                        this.queenNeedsCover = false;
                        extraTurn = true;
                    } else {
                        // Failed to cover
                        this.returnQueenToBoard();
                        this.queenNeedsCover = false;
                        this.queenPocketedBy = null;
                    }
                }
            } else if (qPocketed) {
                this.queenNeedsCover = true;
                this.queenPocketedBy = this.currentPlayer;
                extraTurn = true;
            }

            if (pColorPocketed > 0 && !foul) {
                this.scores[this.currentPlayer] += pColorPocketed;
                extraTurn = true;
            }
        }

        this.pocketedThisTurn = [];
        this.foulCommitted = false;

        // Check Win Condition
        if (this.checkWinCondition()) return;

        if (!extraTurn) {
            this.currentPlayer = this.currentPlayer % this.totalPlayers + 1;
        }

        this.resetStriker();

        if (this.mode === '1p' && this.currentPlayer === 2) {
            this.state = 'AI_THINKING';
        }
    }

    returnCoinToBoard(type) {
        // Find center free space
        let cEntity = new CircleEntity(CONSTANTS.BOARD_SIZE / 2, CONSTANTS.BOARD_SIZE / 2, CONSTANTS.COIN_RADIUS, CONSTANTS.COIN_MASS, type);
        this.entities.push(cEntity);
    }

    returnQueenToBoard() {
        let cEntity = new CircleEntity(CONSTANTS.BOARD_SIZE / 2, CONSTANTS.BOARD_SIZE / 2, CONSTANTS.COIN_RADIUS, CONSTANTS.COIN_MASS, 'queen', 'red');
        this.entities.push(cEntity);
    }

    checkWinCondition() {
        let whiteCount = this.entities.filter(e => e.type === 'white' && !e.isPocketed).length;
        let blackCount = this.entities.filter(e => e.type === 'black' && !e.isPocketed).length;
        let queenOnBoard = this.entities.filter(e => e.type === 'queen' && !e.isPocketed).length > 0;

        if (whiteCount === 0 && !queenOnBoard) {
            this.endGame(1); // Player 1 wins
            return true;
        }
        if (blackCount === 0 && !queenOnBoard) {
            this.endGame(2); // Player 2 wins
            return true;
        }
        return false;
    }

    endGame(winner) {
        this.state = 'GAME_OVER';
        updateHUD(); // hide HUD if needed
        document.getElementById('hud-screen').classList.remove('active');
        document.getElementById('hud-screen').classList.add('hidden');
        document.getElementById('game-over-screen').classList.remove('hidden');
        document.getElementById('game-over-screen').classList.add('active');

        document.getElementById('winner-text').innerText = `Player ${winner} Wins!`;
    }



    draw() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (boardImg.complete) {
            ctx.drawImage(boardImg, 0, 0, canvas.width, canvas.height);
        } else {
            // Backup render if image fails
            ctx.fillStyle = '#f0d9b5';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        // Draw entities
        for (let entity of this.entities) {
            entity.draw(ctx);
        }

        // Draw aiming line
        if (this.state === 'AIMING' && this.isDragging && this.dragCurrent && this.dragStart) {
            let pull = this.dragStart.sub(this.dragCurrent);
            let pow = pull.mag() * 0.15;
            if (pow > CONSTANTS.MAX_POWER) pow = CONSTANTS.MAX_POWER;

            if (pow > 1) {
                let dir = pull.normalize();
                let endPoint = this.striker.pos.add(dir.mul(pow * 10)); // Scale for visual

                ctx.beginPath();
                ctx.moveTo(this.striker.pos.x, this.striker.pos.y);
                ctx.lineTo(endPoint.x, endPoint.y);

                // Color gradient based on power
                let redVal = Math.min(255, Math.floor((pow / CONSTANTS.MAX_POWER) * 255));
                let greenVal = 255 - redVal;
                ctx.strokeStyle = `rgb(${redVal}, ${greenVal}, 0)`;
                ctx.lineWidth = 3;
                ctx.setLineDash([5, 5]);
                ctx.stroke();
                ctx.setLineDash([]);
            }
        }

        if (this.state === 'PLACING_STRIKER') {
            // Highlight baseline
            ctx.beginPath();
            ctx.moveTo(BASELINES.startX, BASELINES.bottom);
            ctx.lineTo(BASELINES.endX, BASELINES.bottom);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.lineWidth = 20;
            ctx.stroke();
        }
    }

    loop() {
        const now = performance.now();
        const dt = now - this.lastFrameTime;

        // Update at roughly 60FPS
        if (dt > 1000 / CONSTANTS.FPS) {
            this.update();
            this.draw();
            this.lastFrameTime = now;
        }

        requestAnimationFrame(this.loop.bind(this));
    }

    start() {
        this.scores = { 1: 0, 2: 0, 3: 0, 4: 0 };
        this.currentPlayer = 1;
        this.setupCoins();
        this.state = 'PLACING_STRIKER';
        this.lastFrameTime = performance.now();
        this.loop();
    }
}

const game = new Game();

// Setup UI interactions
document.querySelectorAll('.menu-btn[data-mode]').forEach(btn => {
    btn.addEventListener('click', (e) => {
        const mode = e.target.getAttribute('data-mode');
        game.mode = mode;

        switch (mode) {
            case '1p':
                game.totalPlayers = 2;
                document.getElementById('start-screen').classList.remove('active');
                document.getElementById('start-screen').classList.add('hidden');
                document.getElementById('difficulty-screen').classList.remove('hidden');
                document.getElementById('difficulty-screen').classList.add('active');
                return; // Wait for difficulty selection
            case '2p': game.totalPlayers = 2; break;
            case '3p': game.totalPlayers = 3; break;
            case '4p': game.totalPlayers = 4; break;
        }

        startGameUI();
    });
});

document.getElementById('diff-back-btn').addEventListener('click', () => {
    document.getElementById('difficulty-screen').classList.remove('active');
    document.getElementById('difficulty-screen').classList.add('hidden');
    document.getElementById('start-screen').classList.remove('hidden');
    document.getElementById('start-screen').classList.add('active');
});

document.getElementById('play-again-btn').addEventListener('click', () => {
    document.getElementById('game-over-screen').classList.remove('active');
    document.getElementById('game-over-screen').classList.add('hidden');
    startGameUI();
});

document.getElementById('main-menu-btn').addEventListener('click', () => {
    document.getElementById('game-over-screen').classList.remove('active');
    document.getElementById('game-over-screen').classList.add('hidden');
    document.getElementById('start-screen').classList.remove('hidden');
    document.getElementById('start-screen').classList.add('active');
    game.state = 'MENU';
});

document.querySelectorAll('.difficulty-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        game.aiDifficulty = e.target.getAttribute('data-diff');
        startGameUI();
    });
});

document.getElementById('restart-btn').addEventListener('click', () => {
    game.setupCoins();
    updateHUD();
});

function startGameUI() {
    document.querySelectorAll('.screen').forEach(s => {
        s.classList.remove('active');
        s.classList.add('hidden');
    });

    document.getElementById('hud-screen').classList.remove('hidden');
    document.getElementById('hud-screen').classList.add('active', 'hud-overlay');

    // Hide top hud for 3P/4P for now or adapt dynamically
    if (game.totalPlayers > 2) {
        // Can add logic to show 4 player scores
    }

    game.start();
    updateHUD();
}

function updateHUD() {
    document.getElementById('turn-indicator').innerText = `Player ${game.currentPlayer}'s Turn`;
    document.querySelector('.score-card.player1 .score-points').innerText = game.scores[1];
    document.querySelector('.score-card.player2 .score-points').innerText = game.scores[2];

    let msg = "";
    if (game.state === 'PLACING_STRIKER') msg = "Place striker on the baseline.";
    else if (game.state === 'AIMING') msg = "Drag backwards to shoot.";
    else if (game.state === 'SIMULATING') msg = "Simulating...";
    else if (game.state === 'AI_THINKING') msg = "Opponent is thinking...";

    if (game.queenNeedsCover) msg += " (Must Cover Queen!)";

    document.getElementById('game-message').innerText = msg;
}

// Hook into state changes simply by polling for prototype update
const originalUpdate = Game.prototype.update;
Game.prototype.update = function () {
    const prevState = this.state;
    originalUpdate.call(this);
    if (prevState !== this.state) {
        updateHUD();
    }
}

