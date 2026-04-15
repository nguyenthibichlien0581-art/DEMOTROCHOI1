import { useEffect, useRef, useState } from 'react';
import { FaceMesh, Results } from '@mediapipe/face_mesh';
import { Camera } from '@mediapipe/camera_utils';

export type Gesture = 'LEFT' | 'RIGHT' | 'NOD' | 'NONE';

export const useFaceTracking = (videoElement: HTMLVideoElement | null) => {
  const [gesture, setGesture] = useState<Gesture>('NONE');
  const [isLoaded, setIsLoaded] = useState(false);
  const faceMeshRef = useRef<FaceMesh | null>(null);
  
  // For nod detection
  const noseYHistory = useRef<number[]>([]);
  const lastNodTime = useRef<number>(0);

  useEffect(() => {
    if (!videoElement) return;

    const faceMesh = new FaceMesh({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
    });

    faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    faceMesh.onResults((results: Results) => {
      if (!results.multiFaceLandmarks || results.multiFaceLandmarks.length === 0) {
        setGesture('NONE');
        return;
      }

      const landmarks = results.multiFaceLandmarks[0];
      
      // 1. Roll detection (Tilt Left/Right)
      // Left eye: 33, Right eye: 263
      const leftEye = landmarks[33];
      const rightEye = landmarks[263];
      
      const dx = rightEye.x - leftEye.x;
      const dy = rightEye.y - leftEye.y;
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);
      
      // 2. Nod detection (Pitch)
      // Nose tip: 1
      const noseTip = landmarks[1];
      noseYHistory.current.push(noseTip.y);
      if (noseYHistory.current.length > 10) {
        noseYHistory.current.shift();
      }

      // Detect sudden vertical movement for nod
      const now = Date.now();
      if (now - lastNodTime.current > 1000) { // Cooldown
        const minY = Math.min(...noseYHistory.current);
        const maxY = Math.max(...noseYHistory.current);
        const diff = maxY - minY;
        
        if (diff > 0.05) { // Threshold for nod
          setGesture('NOD');
          lastNodTime.current = now;
          return;
        }
      }

      // Tilt thresholds
      if (angle > 15) {
        setGesture('RIGHT');
      } else if (angle < -15) {
        setGesture('LEFT');
      } else {
        setGesture('NONE');
      }
    });

    faceMeshRef.current = faceMesh;

    const camera = new Camera(videoElement, {
      onFrame: async () => {
        await faceMesh.send({ image: videoElement });
      },
      width: 640,
      height: 480,
    });

    camera.start().then(() => setIsLoaded(true));

    return () => {
      camera.stop();
      faceMesh.close();
    };
  }, [videoElement]);

  return { gesture, isLoaded };
};
