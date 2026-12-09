import React from 'react';
import { Composition } from 'remotion';
import { KeiolShowcase } from './KeiolShowcase';

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="KeiolShowcase"
        component={KeiolShowcase}
        durationInFrames={360}
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};
