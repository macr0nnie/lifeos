import React, { useState, useEffect } from 'react';
import {
  Text,
  TextInput,
  Pressable,
  View,
  ScrollView,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { initialize, list, add, toggle } from './store';

const ink = '#cdd6f4',
  accent = '#cba6f7',
  green = '#a6e3a1',
  panel = '#313244';
function dateKey(d: Date) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
function Tracker() {
  const db = useSQLiteContext();
  const [today, setToday] = useState(() => dateKey(new Date()));
  const [offset, select] = useState(0);
  const [name, setName] = useState('');
  const [, refresh] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setToday(dateKey(new Date())), 10000);
    return () => clearInterval(timer);
  }, []);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today + 'T12:00:00');
    d.setDate(d.getDate() + i - 6);
    return d;
  });
  const day = dateKey(days[6 - offset]);
  const rows = list(db, day);
  const count = rows.filter((r) => r.done).length;
  function create() {
    if (!name.trim() || offset) return;
    if (!add(db, name, today)) return Alert.alert('That habit already exists.');
    setName('');
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, gap: 16 }}>
      <Text style={{ color: accent, letterSpacing: 2, fontWeight: '700' }}>LIFEOS / HABITS</Text>
      <Text style={{ color: ink, fontSize: 34, fontWeight: '700' }}>
        {offset ? days[6 - offset].toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : 'Today'}
      </Text>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {days.map((d, i) => {
          const active = 6 - i === offset;
          return (
            <Pressable
              key={dateKey(d)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={d.toDateString()}
              onPress={() => select(6 - i)}
              style={{
                flex: 1,
                alignItems: 'center',
                backgroundColor: active ? accent : panel,
                borderRadius: 14,
                paddingVertical: 12,
                gap: 6,
              }}
            >
              <Text style={{ color: active ? '#1e1e2e' : ink }}>
                {d.toLocaleDateString('en', { weekday: 'narrow' })}
              </Text>
              <Text style={{ fontWeight: '700', color: active ? '#1e1e2e' : ink }}>{d.getDate()}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: green, fontSize: 18 }}>
        {count} of {rows.length} complete
      </Text>
      <View style={{ backgroundColor: panel, height: 7, borderRadius: 5 }}>
        <View
          style={{
            backgroundColor: green,
            borderRadius: 5,
            height: 7,
            width: `${(100 * count) / (rows.length || 1)}%`,
          }}
        />
      </View>
      {!rows.length && (
        <Text style={{ color: ink }}>{offset ? 'No habits on this day.' : 'Add your first daily habit below.'}</Text>
      )}
      {rows.map((r) => (
        <Pressable
          key={r.id}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!r.done }}
          onPress={() => {
            toggle(db, r.id, day);
            refresh((n) => n + 1);
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            padding: 16,
            backgroundColor: panel,
            borderRadius: 16,
          }}
        >
          <Text style={{ color: green, fontSize: 22 }}>{r.done ? '☑' : '☐'}</Text>
          <Text style={{ color: ink, fontSize: 18, flex: 1, textDecorationLine: r.done ? 'line-through' : 'none' }}>
            {r.name}
          </Text>
        </Pressable>
      ))}
      {!offset && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            accessibilityLabel="New daily habit"
            value={name}
            onChangeText={setName}
            maxLength={120}
            onSubmitEditing={create}
            placeholder="New daily habit"
            placeholderTextColor="#bac2de"
            style={{
              color: ink,
              borderColor: '#585b70',
              borderWidth: 1,
              padding: 14,
              borderRadius: 14,
              flex: 1,
              fontSize: 16,
            }}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!name.trim()}
            onPress={create}
            style={{
              justifyContent: 'center',
              backgroundColor: accent,
              opacity: name.trim() ? 1 : 0.5,
              padding: 16,
              borderRadius: 14,
            }}
          >
            <Text style={{ fontWeight: '700' }}>Add</Text>
          </Pressable>
        </View>
      )}
      <Text style={{ color: '#a6adc8' }}>Preview · Saved on this device only. No web sync.</Text>
    </ScrollView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#1e1e2e' }}>
        <StatusBar barStyle="light-content" />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SQLiteProvider databaseName="preview.db" onInit={async (db) => initialize(db)}>
            <Tracker />
          </SQLiteProvider>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
