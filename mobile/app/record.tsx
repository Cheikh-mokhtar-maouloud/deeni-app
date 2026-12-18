// Screen 2: recording. The merchant speaks, the app sends the audio and shows what it understood.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { queueAudio, uploadAudio } from '@/outbox';
import { setPendingVoice } from '@/session';
import { Btn, C, Card, ErrorText, Screen, Section, T } from '@/ui';

const EXAMPLES = ['محمد خذا خبزة ونص بالجبن بـ250', 'فاطمة خذات نص خبزة بـ50 وجبن بـ75', 'الشيباني خلّص 2000', 'أحمد 650'];

export default function Record() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder);
  const [phase, setPhase] = useState<'idle' | 'recording' | 'sending'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) return setError('اسمح للتطبيق باستعمال الميكروفون');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await start();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start() {
    setError(null);
    await recorder.prepareToRecordAsync();
    recorder.record();
    setPhase('recording');
  }

  async function stop() {
    await recorder.stop();
    const uri = recorder.uri;
    if (!uri) return setError('لم يُحفظ التسجيل');
    setPhase('sending');
    const net = await NetInfo.fetch();
    if (!net.isConnected) {
      // Saved on the phone. It will be understood when the internet comes back, then the merchant confirms it.
      await queueAudio(uri);
      router.back();
      return;
    }
    try {
      const result = await uploadAudio(uri);
      setPendingVoice(result);
      router.replace('/confirm');
    } catch (e) {
      await queueAudio(uri);
      setError(`${(e as Error).message}. حفظت التسجيل وسأعيد المحاولة.`);
      setPhase('idle');
    }
  }

  const secs = Math.floor((state.durationMillis ?? 0) / 1000);
  return (
    <Screen>
      <View style={{ alignItems: 'center', marginVertical: 24 }}>
        <View style={{ width: 140, height: 140, borderRadius: 70, backgroundColor: phase === 'recording' ? C.redSoft : C.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
          <T size={48} center>🎤</T>
        </View>
        <T size={20} bold center style={{ marginTop: 16 }}>
          {phase === 'recording' ? `أسمعك... ${secs} ث` : phase === 'sending' ? 'أفهم ما قلت...' : 'جاهز'}
        </T>
      </View>
      <ErrorText error={error} />
      {phase === 'recording' ? <Btn title="انتهيت" onPress={stop} /> : null}
      {phase === 'idle' ? <Btn title="سجّل من جديد" onPress={start} /> : null}
      {phase === 'sending' ? <Btn title="..." onPress={() => {}} loading /> : null}
      <Btn title="إلغاء" kind="ghost" onPress={() => { void recorder.stop().catch(() => {}); router.back(); }} />

      <Section title="أمثلة لما يمكن أن تقوله" />
      {EXAMPLES.map((x) => <Card key={x}><T>«{x}»</T></Card>)}
      <T muted size={12}>إذا لم تقل السعر، سأسألك: بكم؟ ولن أكتب أي رقم من عندي.</T>
    </Screen>
  );
}
