import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { playConfirm, playDiceLand, playDiceShake } from '../sound.js';
const UP = new THREE.Vector3(0, 1, 0);
const FACE_NORMALS = {
    1: new THREE.Vector3(0, 1, 0),
    6: new THREE.Vector3(0, -1, 0),
    2: new THREE.Vector3(0, 0, 1),
    5: new THREE.Vector3(0, 0, -1),
    3: new THREE.Vector3(1, 0, 0),
    4: new THREE.Vector3(-1, 0, 0),
};
const PIP_COORDS = {
    1: [[0, 0]],
    2: [[-0.24, 0.24], [0.24, -0.24]],
    3: [[-0.24, 0.24], [0, 0], [0.24, -0.24]],
    4: [[-0.24, 0.24], [0.24, 0.24], [-0.24, -0.24], [0.24, -0.24]],
    5: [[-0.24, 0.24], [0.24, 0.24], [0, 0], [-0.24, -0.24], [0.24, -0.24]],
    6: [[-0.24, 0.25], [0.24, 0.25], [-0.24, 0], [0.24, 0], [-0.24, -0.25], [0.24, -0.25]],
};
function targetQuaternion(value, yawRad) {
    const normal = FACE_NORMALS[value] ?? UP;
    const align = new THREE.Quaternion().setFromUnitVectors(normal, UP);
    const yaw = new THREE.Quaternion().setFromAxisAngle(UP, yawRad);
    return yaw.multiply(align);
}
function buildDieMesh(bodyGeo, bodyMat, pipGeo, pipMat, rimGeo, rimMat) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    for (let face = 1; face <= 6; face++) {
        const normal = FACE_NORMALS[face];
        const coords = PIP_COORDS[face];
        const faceQuat = new THREE.Quaternion().setFromUnitVectors(UP, normal);
        for (const [u, v] of coords) {
            const pip = new THREE.Mesh(pipGeo, pipMat);
            const offset = new THREE.Vector3(u, 0.49, v).applyQuaternion(faceQuat);
            pip.position.copy(offset);
            pip.quaternion.copy(faceQuat);
            group.add(pip);
            const rim = new THREE.Mesh(rimGeo, rimMat);
            const rimOffset = new THREE.Vector3(u, 0.502, v).applyQuaternion(faceQuat);
            rim.position.copy(rimOffset);
            rim.quaternion.copy(faceQuat).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
            group.add(rim);
        }
    }
    return group;
}
/** Lightweight SVG die for the Join hero card. */
export function Die({ value }) {
    const coords = PIP_COORDS[value] ?? PIP_COORDS[5];
    return (_jsxs("svg", { viewBox: "0 0 64 64", width: "60", height: "60", role: "img", "aria-label": `Die showing ${value}`, children: [_jsx("defs", { children: _jsxs("linearGradient", { id: "dieIvory", x1: "0", y1: "0", x2: "1", y2: "1", children: [_jsx("stop", { offset: "0%", stopColor: "#ffffff" }), _jsx("stop", { offset: "100%", stopColor: "#e5e2d9" })] }) }), _jsx("rect", { x: "4", y: "4", width: "56", height: "56", rx: "13", fill: "url(#dieIvory)", stroke: "#c7c2b6", strokeWidth: "2" }), coords.map(([u, v], idx) => (_jsx("circle", { cx: 32 + u * 52, cy: 32 + v * 52, r: "4.6", fill: "#111827" }, idx)))] }));
}
export function Dice({ dice, rollKey, isMine = false, }) {
    const mountRef = useRef(null);
    const [rolling, setRolling] = useState(false);
    const [settled, setSettled] = useState(false);
    const [webglOk, setWebglOk] = useState(true);
    const prevRef = useRef(null);
    const animRef = useRef({ active: false, elapsed: 0, duration: 1.15, idleTime: 0, dice: null });
    const d0 = dice?.[0] ?? null;
    const d1 = dice?.[1] ?? null;
    useEffect(() => {
        const container = mountRef.current;
        if (!container)
            return;
        let renderer;
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
        }
        catch {
            setWebglOk(false);
            return;
        }
        const width = 330;
        const height = 196;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        container.innerHTML = '';
        container.appendChild(renderer.domElement);
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 30);
        camera.position.set(0, 3.75, 3.45);
        camera.lookAt(0, 0.05, 0);
        // Studio lighting: hemisphere ambient + warm key light + cool rim light
        const hemi = new THREE.HemisphereLight(0xf4f8ff, 0x16292f, 1.15);
        scene.add(hemi);
        const keyLight = new THREE.DirectionalLight(0xfff6e8, 1.9);
        keyLight.position.set(2.8, 5.6, 3.2);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(512, 512);
        keyLight.shadow.camera.near = 1;
        keyLight.shadow.camera.far = 14;
        keyLight.shadow.camera.left = -2.6;
        keyLight.shadow.camera.right = 2.6;
        keyLight.shadow.camera.top = 2.2;
        keyLight.shadow.camera.bottom = -2.2;
        keyLight.shadow.bias = -0.001;
        scene.add(keyLight);
        const rimLight = new THREE.DirectionalLight(0x8fd3f4, 0.65);
        rimLight.position.set(-3.2, 2.4, -2.6);
        scene.add(rimLight);
        // Transparent shadow-receiving tabletop plane
        const floorGeo = new THREE.PlaneGeometry(10, 10);
        const floorMat = new THREE.ShadowMaterial({ opacity: 0.42 });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = -0.5;
        floor.receiveShadow = true;
        scene.add(floor);
        // Ceramic-white rounded cube geometry & PBR materials
        const bodyGeo = new RoundedBoxGeometry(1, 1, 1, 5, 0.15);
        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0xf6f3ec,
            roughness: 0.22,
            metalness: 0.03,
        });
        const pipGeo = new THREE.CylinderGeometry(0.086, 0.086, 0.03, 20);
        const pipMat = new THREE.MeshStandardMaterial({
            color: 0x101827,
            roughness: 0.48,
            metalness: 0.05,
        });
        const rimGeo = new THREE.RingGeometry(0.084, 0.1, 20);
        const rimMat = new THREE.MeshStandardMaterial({
            color: 0xd8d3c8,
            roughness: 0.45,
            metalness: 0.02,
            side: THREE.DoubleSide,
        });
        const leftMesh = buildDieMesh(bodyGeo, bodyMat, pipGeo, pipMat, rimGeo, rimMat);
        const rightMesh = buildDieMesh(bodyGeo, bodyMat, pipGeo, pipMat, rimGeo, rimMat);
        scene.add(leftMesh, rightMesh);
        const leftState = {
            mesh: leftMesh,
            baseX: -0.82,
            baseZ: 0.06,
            baseYaw: -0.22,
            pos: new THREE.Vector3(-0.82, 0, 0.06),
            vel: new THREE.Vector3(),
            angVel: new THREE.Vector3(),
            startQuat: targetQuaternion(2, -0.22),
            endQuat: targetQuaternion(2, -0.22),
            bounced: 0,
        };
        const rightState = {
            mesh: rightMesh,
            baseX: 0.82,
            baseZ: -0.06,
            baseYaw: 0.26,
            pos: new THREE.Vector3(0.82, 0, -0.06),
            vel: new THREE.Vector3(),
            angVel: new THREE.Vector3(),
            startQuat: targetQuaternion(4, 0.26),
            endQuat: targetQuaternion(4, 0.26),
            bounced: 0,
        };
        leftMesh.position.copy(leftState.pos);
        leftMesh.quaternion.copy(leftState.endQuat);
        rightMesh.position.copy(rightState.pos);
        rightMesh.quaternion.copy(rightState.endQuat);
        animRef.current.dice = [leftState, rightState];
        let raf = 0;
        let last = performance.now();
        const gravity = -24;
        const frame = (now) => {
            const dt = Math.min(0.033, (now - last) / 1000);
            last = now;
            const anim = animRef.current;
            if (anim.active && anim.dice) {
                anim.elapsed += dt;
                const t = Math.min(1, anim.elapsed / anim.duration);
                for (const die of anim.dice) {
                    // Vertical physics with table bounce
                    die.vel.y += gravity * dt;
                    die.pos.y += die.vel.y * dt;
                    if (die.pos.y < 0) {
                        die.pos.y = 0;
                        if (Math.abs(die.vel.y) > 1.2 && die.bounced < 2) {
                            die.vel.y = -die.vel.y * 0.42;
                            die.bounced += 1;
                        }
                        else {
                            die.vel.y = 0;
                        }
                    }
                    // Smooth horizontal settle back to resting spot
                    const easeOut = 1 - Math.pow(1 - t, 3);
                    die.pos.x = THREE.MathUtils.lerp(die.pos.x + die.vel.x * dt, die.baseX, easeOut * 0.18 + t * 0.12);
                    die.pos.z = THREE.MathUtils.lerp(die.pos.z + die.vel.z * dt, die.baseZ, easeOut * 0.18 + t * 0.12);
                    // Tumble dynamically for 72% of the throw, then slerp smoothly onto exact server target face
                    if (t < 0.72) {
                        const spinScale = 1 - t * 0.35;
                        const spinDelta = new THREE.Quaternion().setFromEuler(new THREE.Euler(die.angVel.x * spinScale * dt, die.angVel.y * spinScale * dt, die.angVel.z * spinScale * dt));
                        die.mesh.quaternion.premultiply(spinDelta).normalize();
                        die.startQuat.copy(die.mesh.quaternion);
                    }
                    else {
                        const settleT = Math.min(1, (t - 0.72) / 0.28);
                        const smooth = settleT * settleT * (3 - 2 * settleT);
                        die.mesh.quaternion.copy(die.startQuat).slerp(die.endQuat, smooth);
                    }
                    die.mesh.position.copy(die.pos);
                }
                if (t >= 1) {
                    anim.active = false;
                    for (const die of anim.dice) {
                        die.pos.set(die.baseX, 0, die.baseZ);
                        die.mesh.position.copy(die.pos);
                        die.mesh.quaternion.copy(die.endQuat);
                    }
                }
            }
            else if (anim.dice) {
                anim.idleTime += dt;
                anim.dice[0].mesh.position.y = Math.sin(anim.idleTime * 1.6) * 0.025;
                anim.dice[1].mesh.position.y = Math.sin(anim.idleTime * 1.6 + 1.2) * 0.025;
            }
            renderer.render(scene, camera);
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        return () => {
            cancelAnimationFrame(raf);
            animRef.current.dice = null;
            bodyGeo.dispose();
            bodyMat.dispose();
            pipGeo.dispose();
            pipMat.dispose();
            rimGeo.dispose();
            rimMat.dispose();
            floorGeo.dispose();
            floorMat.dispose();
            renderer.dispose();
        };
    }, []);
    useEffect(() => {
        if (d0 === null || d1 === null) {
            prevRef.current = null;
            setSettled(false);
            return;
        }
        const key = rollKey ?? `${d0}-${d1}`;
        if (prevRef.current === key)
            return;
        prevRef.current = key;
        setSettled(false);
        setRolling(true);
        playDiceShake();
        const anim = animRef.current;
        if (anim.dice) {
            const [left, right] = anim.dice;
            left.pos.set(-1.1, 0.28, 0.25);
            left.vel.set(0.65, 5.2, -0.55);
            left.angVel.set(20, 16, 13);
            left.bounced = 0;
            left.endQuat.copy(targetQuaternion(d0, -0.22 + (Math.random() - 0.5) * 0.25));
            right.pos.set(1.1, 0.32, -0.25);
            right.vel.set(-0.65, 5.6, 0.55);
            right.angVel.set(-17, 19, -15);
            right.bounced = 0;
            right.endQuat.copy(targetQuaternion(d1, 0.26 + (Math.random() - 0.5) * 0.25));
            anim.elapsed = 0;
            anim.active = true;
        }
        const landTimer = setTimeout(() => {
            setRolling(false);
            setSettled(true);
            playDiceLand();
        }, 1150);
        const confirmTimer = setTimeout(() => {
            playConfirm();
        }, 1220);
        return () => {
            clearTimeout(landTimer);
            clearTimeout(confirmTimer);
        };
    }, [d0, d1, rollKey]);
    const waiting = d0 === null || d1 === null;
    return (_jsxs("div", { className: "dice-wrap", children: [webglOk ? (_jsx("div", { ref: mountRef, className: `dice-canvas-wrap${rolling ? ' is-rolling' : ''}`, role: "img", "aria-label": waiting ? 'Dice ready to roll' : `Dice showing ${d0} and ${d1}` })) : (_jsxs("div", { className: "dice", style: { display: 'flex', gap: 14 }, children: [_jsx(Die, { value: d0 ?? 2 }), _jsx(Die, { value: d1 ?? 4 })] })), !waiting && settled && (_jsx("div", { className: "dice-result-pill", "aria-live": "polite", children: isMine ? `YOU ROLLED ${d0 + d1}` : `ROLLED ${d0 + d1}` }))] }));
}
//# sourceMappingURL=Dice.js.map