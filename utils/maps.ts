import { ref, get } from 'firebase/database';
import { database } from '../firebaseConfig';
import { PricingConfig } from '../types';

const ORS_API_KEY = 'eyJvcmciOiI1YjNjZTM1OTc4NTExMTAwMDFjZjYyNDgiLCJpZCI6IjUwMDgyNmE3YjE1NDRlZjJhMjM3NGNlMWUxN2ZkYzM0IiwiaCI6Im11cm11cjY0In0=';

const DEFAULT_CONFIG: PricingConfig = {
  baseTaxiFee: 26, // Round trip (13 * 2)
  perKmRate: 5,
  runnerServiceFeePercent: 7,
  systemServiceFeePercent: 5,
  enabled: true
};

export const getPricingConfig = async (): Promise<PricingConfig> => {
  try {
    const configRef = ref(database, 'settings/pricing');
    const snapshot = await get(configRef);
    if (snapshot.exists()) {
      return { ...DEFAULT_CONFIG, ...snapshot.val() };
    }
  } catch (error) {
    console.error('Error fetching pricing config:', error);
  }
  return DEFAULT_CONFIG;
};

export const calculatePricing = async (distanceKm: number) => {
  const config = await getPricingConfig();
  
  const errandBaseCost = 20; // Base cost for the errand itself
  const taxiFee = config.baseTaxiFee;
  const distanceCost = distanceKm * config.perKmRate;
  
  const totalErrandCost = errandBaseCost + distanceCost + taxiFee;
  
  // Runner's service fee (7% of total)
  const runnerServiceFee = totalErrandCost * (config.runnerServiceFeePercent / 100);
  
  // System's service fee (5% of total)
  const systemServiceFee = totalErrandCost * (config.systemServiceFeePercent / 100);
  
  const finalTotal = totalErrandCost + runnerServiceFee + systemServiceFee;

  return {
    total: Number(finalTotal.toFixed(2)),
    errandCost: Number(totalErrandCost.toFixed(2)),
    taxiFee: Number(taxiFee.toFixed(2)),
    runnerServiceFee: Number(runnerServiceFee.toFixed(2)),
    systemServiceFee: Number(systemServiceFee.toFixed(2)),
    distanceKm: Number(distanceKm.toFixed(2))
  };
};

export interface RouteData {
  distance: number; // in km
  duration: number; // in minutes
  geometry: any[]; // polyline geometry
}

export const getRouteInfo = async (
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): Promise<RouteData | null> => {
  try {
    const response = await fetch(
      `https://api.openrouteservice.org/v2/directions/driving-car?api_key=${ORS_API_KEY}&start=${startLng},${startLat}&end=${endLng},${endLat}`
    );

    if (!response.ok) {
      throw new Error('Failed to fetch route');
    }

    const data = await response.json();
    const route = data.features[0];
    
    return {
      distance: route.properties.summary.distance / 1000, // convert meters to km
      duration: route.properties.summary.duration / 60, // convert seconds to minutes
      geometry: route.geometry.coordinates, // Array of [lng, lat]
    };
  } catch (error) {
    console.warn('Using fallback distance calculation due to route API issue:', error instanceof Error ? error.message : 'Unknown error');
    // Fallback to Haversine distance if API fails
    const distance = calculateHaversineDistance(startLat, startLng, endLat, endLng);
    return {
      distance,
      duration: (distance / 40) * 60, // Assume 40km/h average speed
      geometry: [],
    };
  }
};

export const calculateHaversineDistance = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};
