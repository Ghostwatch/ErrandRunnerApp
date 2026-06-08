import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../constants/colors';
import { MaterialIcons } from '@expo/vector-icons';

const Map: React.FC<any> = ({ pickupCoords, deliveryCoords, runnerCoords, routeCoordinates }) => {
  const getLat = (coords: any) => coords?.latitude ?? coords?.lat;
  const getLng = (coords: any) => coords?.longitude ?? coords?.lng;

  const pLat = getLat(pickupCoords);
  const pLng = getLng(pickupCoords);
  const dLat = getLat(deliveryCoords);
  const dLng = getLng(deliveryCoords);

  return (
    <View style={[styles.container, styles.webPlaceholder]}>
      <MaterialIcons name="map" size={48} color={colors.gray} />
      <Text style={styles.placeholderText}>Interactive map is available on the mobile app.</Text>
      <View style={styles.coordsInfo}>
        {pLat !== undefined && pLng !== undefined && (
          <Text style={styles.coordText}>📍 Pickup: {pLat.toFixed(4)}, {pLng.toFixed(4)}</Text>
        )}
        {dLat !== undefined && dLng !== undefined && (
          <Text style={styles.coordText}>🏁 Delivery: {dLat.toFixed(4)}, {dLng.toFixed(4)}</Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: 250,
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#f0f0f0',
  },
  webPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  placeholderText: {
    marginTop: 12,
    color: colors.gray,
    textAlign: 'center',
    fontSize: 14,
  },
  coordsInfo: {
    marginTop: 20,
    gap: 8,
  },
  coordText: {
    fontSize: 12,
    color: colors.dark,
    fontWeight: '500',
  },
});

export default Map;
