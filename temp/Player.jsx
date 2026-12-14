// Player.jsx — React Three Fiber wrapper around createPlayer()
// <Player config={{ jersey: '#0055a4', number: 7 }} animation="run" position={[0, 0, -2]} />
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { createPlayer } from './player.js';

export default function Player({ config, animation = 'idle', onEvent, then, ...props }) {
  const player = useMemo(() => createPlayer(config), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (config) player.setConfig(config); }, [player, config]);
  useEffect(() => { player.play(animation, { onEvent, then }); }, [player, animation]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => player.dispose(), [player]);
  useFrame((_, dt) => player.update(dt));

  return <primitive object={player.object} {...props} />;
}

// Plain three.js (no R3F):
//   const player = createPlayer({...}); scene.add(player.object);
//   renderer.setAnimationLoop(() => { player.update(clock.getDelta()); renderer.render(scene, camera); });
