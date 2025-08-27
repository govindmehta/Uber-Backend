// Global variables
let currentUser = null;
let currentRider = null;
let userLocationInterval = null;
let riderLocationInterval = null;
let userDestination = null;
let ws = null;

const GRAPHQL_ENDPOINT = 'http://localhost:3000/graphql';
const WS_ENDPOINT = 'ws://localhost:3000/graphql';
const LOCATION_UPDATE_INTERVAL = 30000; // 30 seconds

// Tab management
function showTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.add('hidden');
    });
    
    document.querySelectorAll('.tab').forEach(button => {
        button.classList.remove('active');
    });
    
    document.getElementById(`${tabName}-tab`).classList.remove('hidden');
    event.target.classList.add('active');
}

// Utility functions
function showStatus(elementId, message, type = 'info') {
    const statusElement = document.getElementById(elementId);
    statusElement.textContent = message;
    statusElement.className = `status ${type}`;
    statusElement.classList.remove('hidden');
    
    setTimeout(() => {
        statusElement.classList.add('hidden');
    }, 5000);
}

function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of Earth in kilometers
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
        Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
        Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c; // Distance in kilometers
}

// OSRM API for accurate driving distance and time
async function getDrivingDistanceAndETA(fromLat, fromLng, toLat, toLng) {
    try {
        const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=false`;
        
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error('OSRM API request failed');
        }
        
        const data = await response.json();
        const route = data?.routes?.[0];
        
        if (!route) {
            throw new Error('No route found');
        }
        
        return {
            distanceKm: route.distance / 1000, // Convert meters to kilometers
            durationMinutes: Math.round(route.duration / 60), // Convert seconds to minutes
            distanceMeters: route.distance,
            durationSeconds: route.duration
        };
    } catch (error) {
        console.error('OSRM API error:', error);
        // Fallback to straight-line calculation
        const straightDistance = calculateDistance(fromLat, fromLng, toLat, toLng);
        return {
            distanceKm: straightDistance,
            durationMinutes: Math.round((straightDistance / 40) * 60), // Assume 40 km/h
            distanceMeters: straightDistance * 1000,
            durationSeconds: Math.round((straightDistance / 40) * 3600),
            fallback: true
        };
    }
}

function estimateTime(distanceKm, speedKmh = 40) {
    return Math.round((distanceKm / speedKmh) * 60); // Time in minutes
}

// GraphQL requests
async function graphqlRequest(query, variables = {}) {
    try {
        const response = await fetch(GRAPHQL_ENDPOINT, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                query,
                variables
            })
        });
        
        const result = await response.json();
        
        if (result.errors) {
            throw new Error(result.errors[0].message);
        }
        
        return result.data;
    } catch (error) {
        console.error('GraphQL request failed:', error);
        throw error;
    }
}

// User functions
async function createOrSelectUser() {
    const name = document.getElementById('userName').value.trim();
    const email = document.getElementById('userEmail').value.trim();
    const selectedUserId = document.getElementById('userSelect').value;
    
    try {
        if (selectedUserId) {
            const query = `
                query GetUser($id: ID!) {
                    getUser(id: $id) {
                        id
                        name
                        email
                        latitude
                        longitude
                    }
                }
            `;
            
            const data = await graphqlRequest(query, { id: selectedUserId });
            currentUser = data.getUser;
            showStatus('userStatus', `Selected user: ${currentUser.name}`, 'success');
        } else if (name && email) {
            if (!navigator.geolocation) {
                throw new Error('Geolocation is not supported by this browser');
            }
            
            navigator.geolocation.getCurrentPosition(async (position) => {
                try {
                    const mutation = `
                        mutation CreateUser($name: String!, $email: String!, $latitude: Float!, $longitude: Float!) {
                            createUser(name: $name, email: $email, latitude: $latitude, longitude: $longitude) {
                                id
                                name
                                email
                                latitude
                                longitude
                            }
                        }
                    `;
                    
                    const data = await graphqlRequest(mutation, {
                        name,
                        email,
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude
                    });
                    
                    currentUser = data.createUser;
                    showStatus('userStatus', `User ready: ${currentUser.name}`, 'success');
                } catch (error) {
                    showStatus('userStatus', `Error creating user: ${error.message}`, 'error');
                }
            });
        } else {
            throw new Error('Please provide name and email or select an existing user');
        }
    } catch (error) {
        showStatus('userStatus', `Error: ${error.message}`, 'error');
    }
}

async function createOrSelectRider() {
    const name = document.getElementById('riderName').value.trim();
    const selectedRiderId = document.getElementById('riderSelect').value;
    
    try {
        if (selectedRiderId) {
            const query = `
                query GetRider($id: ID!) {
                    getRider(id: $id) {
                        id
                        name
                        latitude
                        longitude
                        available
                    }
                }
            `;
            
            const data = await graphqlRequest(query, { id: selectedRiderId });
            currentRider = data.getRider;
            document.getElementById('riderAvailable').checked = currentRider.available;
            showStatus('riderStatus', `Selected rider: ${currentRider.name}`, 'success');
        } else if (name) {
            if (!navigator.geolocation) {
                throw new Error('Geolocation is not supported by this browser');
            }
            
            navigator.geolocation.getCurrentPosition(async (position) => {
                try {
                    const mutation = `
                        mutation CreateRider($name: String!, $latitude: Float!, $longitude: Float!) {
                            createRider(name: $name, latitude: $latitude, longitude: $longitude) {
                                id
                                name
                                latitude
                                longitude
                                available
                            }
                        }
                    `;
                    
                    const data = await graphqlRequest(mutation, {
                        name,
                        latitude: position.coords.latitude,
                        longitude: position.coords.longitude
                    });
                    
                    currentRider = data.createRider;
                    document.getElementById('riderAvailable').checked = currentRider.available;
                    showStatus('riderStatus', `Created rider: ${currentRider.name}`, 'success');
                    loadRiders();
                } catch (error) {
                    showStatus('riderStatus', `Error creating rider: ${error.message}`, 'error');
                }
            });
        } else {
            throw new Error('Please provide name or select an existing rider');
        }
    } catch (error) {
        showStatus('riderStatus', `Error: ${error.message}`, 'error');
    }
}

// Location tracking with 30-second intervals
function startUserLocationTracking() {
    if (!currentUser) {
        showStatus('userStatus', 'Please select/create a user first', 'error');
        return;
    }
    
    if (!navigator.geolocation) {
        showStatus('userStatus', 'Geolocation is not supported', 'error');
        return;
    }
    
    async function updateUserLocation() {
        navigator.geolocation.getCurrentPosition(async (position) => {
            const { latitude, longitude } = position.coords;
            
            document.getElementById('userLocationInfo').innerHTML = `
                <strong>📍 Current Location:</strong><br>
                Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}<br>
                Updated: ${new Date().toLocaleTimeString()}
            `;
            document.getElementById('userLocationInfo').classList.remove('hidden');
            
            try {
                const mutation = `
                    mutation UpdateUserLocation($userId: ID!, $latitude: Float!, $longitude: Float!) {
                        updateUserLocation(userId: $userId, latitude: $latitude, longitude: $longitude) {
                            id
                            latitude
                            longitude
                        }
                    }
                `;
                
                await graphqlRequest(mutation, {
                    userId: currentUser.id,
                    latitude,
                    longitude
                });
                
                currentUser.latitude = latitude;
                currentUser.longitude = longitude;
                
                // Update distance and time if destination is set
                updateDestinationInfo();
            } catch (error) {
                console.error('Failed to update user location:', error);
            }
        });
    }
    
    // Update immediately, then every 30 seconds
    updateUserLocation();
    userLocationInterval = setInterval(updateUserLocation, LOCATION_UPDATE_INTERVAL);
    
    document.getElementById('startUserTracking').disabled = true;
    document.getElementById('stopUserTracking').disabled = false;
    showStatus('userStatus', 'Location tracking started (30s intervals)', 'success');
}

function stopUserLocationTracking() {
    if (userLocationInterval) {
        clearInterval(userLocationInterval);
        userLocationInterval = null;
    }
    
    document.getElementById('startUserTracking').disabled = false;
    document.getElementById('stopUserTracking').disabled = true;
    showStatus('userStatus', 'Location tracking stopped', 'info');
}

function startRiderLocationTracking() {
    if (!currentRider) {
        showStatus('riderStatus', 'Please select/create a rider first', 'error');
        return;
    }
    
    if (!navigator.geolocation) {
        showStatus('riderStatus', 'Geolocation is not supported', 'error');
        return;
    }
    
    async function updateRiderLocation() {
        navigator.geolocation.getCurrentPosition(async (position) => {
            const { latitude, longitude } = position.coords;
            
            document.getElementById('riderLocationInfo').innerHTML = `
                <strong>📍 Current Location:</strong><br>
                Lat: ${latitude.toFixed(6)}, Lng: ${longitude.toFixed(6)}<br>
                Updated: ${new Date().toLocaleTimeString()}
            `;
            document.getElementById('riderLocationInfo').classList.remove('hidden');
            
            try {
                const mutation = `
                    mutation UpdateRiderLocation($riderId: ID!, $latitude: Float!, $longitude: Float!) {
                        updateRiderLocation(riderId: $riderId, latitude: $latitude, longitude: $longitude) {
                            id
                            latitude
                            longitude
                        }
                    }
                `;
                
                await graphqlRequest(mutation, {
                    riderId: currentRider.id,
                    latitude,
                    longitude
                });
                
                currentRider.latitude = latitude;
                currentRider.longitude = longitude;
            } catch (error) {
                console.error('Failed to update rider location:', error);
            }
        });
    }
    
    // Update immediately, then every 30 seconds
    updateRiderLocation();
    riderLocationInterval = setInterval(updateRiderLocation, LOCATION_UPDATE_INTERVAL);
    
    document.getElementById('startRiderTracking').disabled = true;
    document.getElementById('stopRiderTracking').disabled = false;
    showStatus('riderStatus', 'Location tracking started (30s intervals)', 'success');
}

function stopRiderLocationTracking() {
    if (riderLocationInterval) {
        clearInterval(riderLocationInterval);
        riderLocationInterval = null;
    }
    
    document.getElementById('startRiderTracking').disabled = false;
    document.getElementById('stopRiderTracking').disabled = true;
    showStatus('riderStatus', 'Location tracking stopped', 'info');
}

// Destination and journey management
function setDestination() {
    const lat = parseFloat(document.getElementById('destLat').value);
    const lng = parseFloat(document.getElementById('destLng').value);
    
    if (isNaN(lat) || isNaN(lng)) {
        showStatus('userStatus', 'Please enter valid coordinates', 'error');
        return;
    }
    
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        showStatus('userStatus', 'Please enter valid latitude (-90 to 90) and longitude (-180 to 180)', 'error');
        return;
    }
    
    userDestination = { latitude: lat, longitude: lng };
    updateDestinationInfo();
    showStatus('userStatus', 'Destination set successfully', 'success');
}

async function updateDestinationInfo() {
    if (!currentUser || !userDestination) return;
    
    try {
        const routeInfo = await getDrivingDistanceAndETA(
            currentUser.latitude,
            currentUser.longitude,
            userDestination.latitude,
            userDestination.longitude
        );
        
        const fallbackText = routeInfo.fallback ? ' (straight-line estimate)' : '';
        
        document.getElementById('destinationInfo').innerHTML = `
            <strong>🎯 Destination:</strong><br>
            Lat: ${userDestination.latitude}, Lng: ${userDestination.longitude}<br>
            <strong>Distance:</strong> ${routeInfo.distanceKm.toFixed(2)} km${fallbackText}<br>
            <strong>Est. Time:</strong> ${routeInfo.durationMinutes} minutes${fallbackText}
        `;
        document.getElementById('destinationInfo').classList.remove('hidden');
    } catch (error) {
        console.error('Error updating destination info:', error);
        
        // Fallback to straight-line calculation
        const distance = calculateDistance(
            currentUser.latitude,
            currentUser.longitude,
            userDestination.latitude,
            userDestination.longitude
        );
        const estimatedTime = estimateTime(distance);
        
        document.getElementById('destinationInfo').innerHTML = `
            <strong>🎯 Destination:</strong><br>
            Lat: ${userDestination.latitude}, Lng: ${userDestination.longitude}<br>
            <strong>Distance:</strong> ${distance.toFixed(2)} km (straight-line)<br>
            <strong>Est. Time:</strong> ${estimatedTime} minutes (estimate)
        `;
        document.getElementById('destinationInfo').classList.remove('hidden');
    }
}

// Rider availability toggle
async function toggleRiderAvailability() {
    if (!currentRider) {
        showStatus('riderStatus', 'Please select/create a rider first', 'error');
        document.getElementById('riderAvailable').checked = false;
        return;
    }
    
    const available = document.getElementById('riderAvailable').checked;
    
    try {
        const mutation = `
            mutation SetRiderAvailability($riderId: ID!, $available: Boolean!) {
                setRiderAvailability(riderId: $riderId, available: $available) {
                    id
                    available
                }
            }
        `;
        
        await graphqlRequest(mutation, {
            riderId: currentRider.id,
            available
        });
        
        currentRider.available = available;
        showStatus('riderStatus', `Availability: ${available ? 'Available' : 'Unavailable'}`, 'success');
    } catch (error) {
        showStatus('riderStatus', `Error updating availability: ${error.message}`, 'error');
        document.getElementById('riderAvailable').checked = !available;
    }
}

// Load available riders
async function loadAvailableRiders() {
    if (!currentUser) {
        showStatus('userStatus', 'Please select/create a user first', 'error');
        return;
    }
    
    try {
        const query = `
            query GetAvailableRiders($userId: ID!) {
                getAvailableRiders(userId: $userId) {
                    id
                    name
                    latitude
                    longitude
                    available
                }
            }
        `;
        
        const data = await graphqlRequest(query, { userId: currentUser.id });
        const riders = data.getAvailableRiders;
        
        const ridersContainer = document.getElementById('availableRiders');
        
        if (riders.length === 0) {
            ridersContainer.innerHTML = '<p>No available riders found nearby.</p>';
            return;
        }
        
        // Calculate driving distances for all riders
        ridersContainer.innerHTML = '<p>Loading rider distances...</p>';
        
        const riderCards = await Promise.all(riders.map(async (rider) => {
            try {
                const routeInfo = await getDrivingDistanceAndETA(
                    currentUser.latitude,
                    currentUser.longitude,
                    rider.latitude,
                    rider.longitude
                );
                
                const fallbackText = routeInfo.fallback ? ' (estimate)' : '';
                
                return `
                    <div class="rider-card">
                        <strong>🚗 ${rider.name}</strong><br>
                        <span class="distance">📍 ${routeInfo.distanceKm.toFixed(2)} km away${fallbackText}</span><br>
                        <span class="distance">⏱️ ~${routeInfo.durationMinutes} min${fallbackText}</span><br>
                        <button onclick="bookRide('${rider.id}')" style="margin-top: 10px; width: auto; padding: 5px 15px;">
                            Book Ride
                        </button>
                    </div>
                `;
            } catch (error) {
                // Fallback to straight-line calculation
                const distance = calculateDistance(
                    currentUser.latitude,
                    currentUser.longitude,
                    rider.latitude,
                    rider.longitude
                );
                const estimatedTime = estimateTime(distance);
                
                return `
                    <div class="rider-card">
                        <strong>🚗 ${rider.name}</strong><br>
                        <span class="distance">📍 ${distance.toFixed(2)} km away (straight-line)</span><br>
                        <span class="distance">⏱️ ~${estimatedTime} min (estimate)</span><br>
                        <button onclick="bookRide('${rider.id}')" style="margin-top: 10px; width: auto; padding: 5px 15px;">
                            Book Ride
                        </button>
                    </div>
                `;
            }
        }));
        
        ridersContainer.innerHTML = riderCards.join('');
        
    } catch (error) {
        showStatus('userStatus', `Error loading riders: ${error.message}`, 'error');
    }
}

// Book a ride
async function bookRide(riderId) {
    if (!currentUser) {
        showStatus('userStatus', 'Please select/create a user first', 'error');
        return;
    }
    
    try {
        const mutation = `
            mutation BookRide($userId: ID!, $riderId: ID!) {
                bookRide(userId: $userId, riderId: $riderId) {
                    id
                    status
                    rider {
                        id
                        name
                    }
                }
            }
        `;
        
        const data = await graphqlRequest(mutation, {
            userId: currentUser.id,
            riderId
        });
        
        showStatus('userStatus', `Ride booked with ${data.bookRide.rider.name}!`, 'success');
        loadCurrentRide();
        
    } catch (error) {
        showStatus('userStatus', `Error booking ride: ${error.message}`, 'error');
    }
}

// Load current ride
async function loadCurrentRide() {
    if (!currentUser) return;
    
    try {
        const query = `
            query GetUser($id: ID!) {
                getUser(id: $id) {
                    id
                    currentRide {
                        id
                        status
                        rider {
                            id
                            name
                            latitude
                            longitude
                        }
                    }
                }
            }
        `;
        
        const data = await graphqlRequest(query, { id: currentUser.id });
        const user = data.getUser;
        
        const currentRideContainer = document.getElementById('currentRide');
        
        if (!user.currentRide) {
            currentRideContainer.innerHTML = '<p>No active ride.</p>';
            return;
        }
        
        const ride = user.currentRide;
        
        try {
            // Get driving distance to rider
            const riderRouteInfo = await getDrivingDistanceAndETA(
                currentUser.latitude,
                currentUser.longitude,
                ride.rider.latitude,
                ride.rider.longitude
            );
            
            let destinationInfo = '';
            if (userDestination) {
                try {
                    // Get driving distance to destination
                    const destRouteInfo = await getDrivingDistanceAndETA(
                        currentUser.latitude,
                        currentUser.longitude,
                        userDestination.latitude,
                        userDestination.longitude
                    );
                    
                    const fallbackText = destRouteInfo.fallback ? ' (estimate)' : '';
                    destinationInfo = `
                        <strong>To Destination:</strong> ${destRouteInfo.distanceKm.toFixed(2)} km, ~${destRouteInfo.durationMinutes} min${fallbackText}<br>
                    `;
                } catch (error) {
                    // Fallback for destination
                    const destDistance = calculateDistance(
                        currentUser.latitude,
                        currentUser.longitude,
                        userDestination.latitude,
                        userDestination.longitude
                    );
                    const destTime = estimateTime(destDistance);
                    destinationInfo = `
                        <strong>To Destination:</strong> ${destDistance.toFixed(2)} km, ~${destTime} min (estimate)<br>
                    `;
                }
            }
            
            const riderFallbackText = riderRouteInfo.fallback ? ' (estimate)' : '';
            
            currentRideContainer.innerHTML = `
                <div class="ride-card">
                    <strong>🎯 Status:</strong> ${ride.status}<br>
                    <strong>🚗 Rider:</strong> ${ride.rider.name}<br>
                    <strong>📍 Rider Distance:</strong> ${riderRouteInfo.distanceKm.toFixed(2)} km, ~${riderRouteInfo.durationMinutes} min${riderFallbackText}<br>
                    ${destinationInfo}
                    <div style="margin-top: 10px;">
                        <button onclick="cancelRide()" style="width: auto; padding: 5px 15px; margin-right: 10px; background: #dc3545;">
                            Cancel
                        </button>
                        <button onclick="completeRide()" style="width: auto; padding: 5px 15px; background: #28a745;">
                            Complete
                        </button>
                    </div>
                </div>
            `;
        } catch (error) {
            // Fallback to straight-line calculation
            const riderDistance = calculateDistance(
                currentUser.latitude,
                currentUser.longitude,
                ride.rider.latitude,
                ride.rider.longitude
            );
            
            let destinationInfo = '';
            if (userDestination) {
                const destDistance = calculateDistance(
                    currentUser.latitude,
                    currentUser.longitude,
                    userDestination.latitude,
                    userDestination.longitude
                );
                const destTime = estimateTime(destDistance);
                destinationInfo = `
                    <strong>To Destination:</strong> ${destDistance.toFixed(2)} km, ~${destTime} min (estimate)<br>
                `;
            }
            
            currentRideContainer.innerHTML = `
                <div class="ride-card">
                    <strong>🎯 Status:</strong> ${ride.status}<br>
                    <strong>🚗 Rider:</strong> ${ride.rider.name}<br>
                    <strong>📍 Rider Distance:</strong> ${riderDistance.toFixed(2)} km (straight-line)<br>
                    ${destinationInfo}
                    <div style="margin-top: 10px;">
                        <button onclick="cancelRide()" style="width: auto; padding: 5px 15px; margin-right: 10px; background: #dc3545;">
                            Cancel
                        </button>
                        <button onclick="completeRide()" style="width: auto; padding: 5px 15px; background: #28a745;">
                            Complete
                        </button>
                    </div>
                </div>
            `;
        }
        
    } catch (error) {
        console.error('Error loading current ride:', error);
    }
}

// Cancel and complete ride functions
async function cancelRide() {
    if (!currentUser) return;
    
    try {
        const mutation = `
            mutation CancelRide($userId: ID!) {
                cancelRide(userId: $userId) {
                    id
                    status
                }
            }
        `;
        
        await graphqlRequest(mutation, { userId: currentUser.id });
        showStatus('userStatus', 'Ride cancelled', 'info');
        loadCurrentRide();
        
    } catch (error) {
        showStatus('userStatus', `Error cancelling ride: ${error.message}`, 'error');
    }
}

async function completeRide() {
    if (!currentUser) return;
    
    try {
        const mutation = `
            mutation CompleteRide($userId: ID!) {
                completeRide(userId: $userId) {
                    id
                    status
                }
            }
        `;
        
        await graphqlRequest(mutation, { userId: currentUser.id });
        showStatus('userStatus', 'Ride completed! 🎉', 'success');
        userDestination = null; // Clear destination
        document.getElementById('destinationInfo').classList.add('hidden');
        loadCurrentRide();
        
    } catch (error) {
        showStatus('userStatus', `Error completing ride: ${error.message}`, 'error');
    }
}

// Load all riders (simplified)
async function loadAllRiders() {
    try {
        const query = `
            query {
                getAllRiders {
                    id
                    name
                    available
                }
            }
        `;
        
        const data = await graphqlRequest(query);
        const riders = data.getAllRiders;
        
        const ridersContainer = document.getElementById('allRiders');
        ridersContainer.innerHTML = riders.map(rider => `
            <div class="rider-card">
                <strong>🚗 ${rider.name}</strong><br>
                <span class="${rider.available ? 'available' : 'unavailable'}">
                    ● ${rider.available ? 'Available' : 'Unavailable'}
                </span>
            </div>
        `).join('');
        
    } catch (error) {
        console.error('Error loading riders:', error);
        document.getElementById('allRiders').innerHTML = '<p>Error loading riders</p>';
    }
}

// Load riders for dropdown
async function loadRiders() {
    try {
        const query = `
            query {
                getAllRiders {
                    id
                    name
                }
            }
        `;
        
        const data = await graphqlRequest(query);
        const riders = data.getAllRiders;
        
        const select = document.getElementById('riderSelect');
        select.innerHTML = '<option value="">-- Select Rider --</option>' + 
            riders.map(rider => `<option value="${rider.id}">${rider.name}</option>`).join('');
        
    } catch (error) {
        console.error('Error loading riders for dropdown:', error);
    }
}

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    loadRiders();
    
    // Auto-refresh current ride every 30 seconds
    setInterval(() => {
        if (currentUser) {
            loadCurrentRide();
        }
    }, 30000);
});
