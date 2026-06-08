import React from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { colors } from '../constants/colors';

const Map: React.FC<any> = ({ pickupCoords, deliveryCoords, runnerCoords, routeCoordinates }) => {
  const getCoords = (coords: any) => {
    if (!coords) return null;
    return {
      latitude: coords.latitude ?? coords.lat,
      longitude: coords.longitude ?? coords.lng,
    };
  };

  const pCoords = getCoords(pickupCoords);
  const dCoords = getCoords(deliveryCoords);
  const rCoords = getCoords(runnerCoords);

  return (
    <MapView
      style={styles.map}
      provider={PROVIDER_GOOGLE}
      initialRegion={{
        latitude: pCoords?.latitude || -22.56,
        longitude: pCoords?.longitude || 17.08,
        latitudeDelta: 0.0922,
        longitudeDelta: 0.0421,
      }}
    >
      {pCoords && (
        <Marker
          coordinate={pCoords}
          title="Pickup"
          pinColor={colors.primary}
        />
      )}
      {dCoords && (
        <Marker
          coordinate={dCoords}
          title="Delivery"
          pinColor={colors.info}
        />
      )}
      {rCoords && (
        <Marker
          coordinate={rCoords}
          title="Runner"
          description="Live Location"
        >
          <Marker coordinate={rCoords} pinColor={colors.success} />
        </Marker>
      )}
      {routeCoordinates && routeCoordinates.length > 0 && (
        <Polyline
          coordinates={routeCoordinates.map((c: any) => ({
            latitude: c.latitude ?? c.lat,
            longitude: c.longitude ?? c.lng,
          }))}
          strokeWidth={3}
          strokeColor={colors.primary}
        />
      )}
    </MapView>
  );
};

const styles = StyleSheet.create({
  map: {
    height: 250,
    width: '100%',
    borderRadius: 12,
  },
});

export default Map;
